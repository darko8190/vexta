using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Hr;

/// <summary>
/// Time off: asked for by anyone, answered by the people who run the company.
///
/// One controller for both halves, because they are the same rows. An employee reaches it
/// without a role check and only ever sees their own — the employee is taken from the token,
/// never from the query string. A manager passes <c>employe</c> and sees whoever they asked for.
/// </summary>
[ApiController]
[Route("api/conges")]
[StaffOnly]
[Authorize(Roles = Roles.Staff)]
[RequireActiveSubscription]
public class LeaveController(
    VextaDbContext db,
    ICurrentUserService currentUser,
    IMailgunService mailgun,
    IConfiguration configuration,
    ILogger<LeaveController> logger) : ControllerBase
{
    private string FrontendUrl => configuration["Frontend:BaseUrl"]?.TrimEnd('/') ?? "http://localhost:3000";

    /// <summary>Whether employees may ask for leave, and who is told of each request (Paramètres › Employés et rôles).</summary>
    [HttpGet("reglages")]
    public async Task<ActionResult<LeaveSettingsDto>> Settings(CancellationToken ct)
    {
        var tenantId = currentUser.TenantId;
        var settings = await db.BillingSettings.AsNoTracking().FirstOrDefaultAsync(b => b.TenantId == tenantId, ct);
        return Ok(new LeaveSettingsDto(
            settings?.LeaveRequestsEnabled ?? true,
            settings?.LeaveRequestEmails ?? [],
            settings?.LeaveRequestEmployeeIds ?? []));
    }

    [HttpPut("reglages")]
    [Authorize(Roles = Roles.Owner)]
    public async Task<ActionResult<LeaveSettingsDto>> SaveSettings(LeaveSettingsDto request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        if (JobApplicationNotifier.BadEmail(request.Emails) is { } bad)
            return BadRequest(new { message = $"« {bad} » n'est pas un courriel valide." });

        var wanted = (request.EmployeeIds ?? []).Distinct().ToList();
        var known = await db.Employees.Where(e => wanted.Contains(e.Id)).Select(e => e.Id).ToListAsync(ct);

        var settings = await db.BillingSettings.FirstOrDefaultAsync(b => b.TenantId == tenantId, ct);
        if (settings is null)
        {
            settings = new Domain.BillingSettings { TenantId = tenantId };
            db.BillingSettings.Add(settings);
        }
        settings.LeaveRequestsEnabled = request.Enabled;
        settings.LeaveRequestEmails = JobApplicationNotifier.CleanEmails(request.Emails);
        settings.LeaveRequestEmployeeIds = [.. wanted.Where(known.Contains)];
        settings.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return await Settings(ct);
    }
    /// <param name="employe">
    /// Whose requests. Ignored for anyone who is not a manager: they get their own, whatever
    /// they ask for.
    /// </param>
    /// <param name="statut">Only requests in this state. Omitted means all of them.</param>
    [HttpGet]
    public async Task<ActionResult<List<LeaveRequestDto>>> List(
        [FromQuery] Guid? employe, [FromQuery] LeaveStatus? statut, CancellationToken ct)
    {
        var scope = await ScopeAsync(employe, ct);
        if (scope.Forbidden) return Forbid();

        var items = await db.LeaveRequests.AsNoTracking()
            .Where(l => scope.EmployeeId == null || l.EmployeeId == scope.EmployeeId)
            .Where(l => statut == null || l.Status == statut)
            // Waiting first, then by when the leave starts: the list is worked top to bottom,
            // and an answered request is history the moment it is answered.
            .OrderBy(l => l.Status == LeaveStatus.EnAttente ? 0 : 1)
            .ThenBy(l => l.StartDate)
            .Select(Projection())
            .ToListAsync(ct);

        return Ok(items);
    }

    /// <summary>
    /// Files a request. A manager may file one for somebody else; anyone else files their own,
    /// and the employee id in the body is ignored rather than refused — a browser that sends a
    /// stale one must not be able to put a holiday on another person's file.
    /// </summary>
    [HttpPost]
    [RequireBusinessTenant]
    public async Task<ActionResult<LeaveRequestDto>> Create(SaveLeaveRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();

        // Turned off by the company: only a manager filing for somebody else gets through.
        var leaveSettings = await db.BillingSettings.AsNoTracking().FirstOrDefaultAsync(b => b.TenantId == tenantId, ct);
        if (leaveSettings is { LeaveRequestsEnabled: false } && !IsManager)
        {
            return BadRequest(new { message = "Votre entreprise ne reçoit pas de demandes de congé ici." });
        }

        var employeeId = IsManager
            ? request.EmployeeId ?? await MyEmployeeIdAsync(ct)
            : await MyEmployeeIdAsync(ct);

        if (employeeId is not { } id)
        {
            return BadRequest(new { message = "Aucune fiche d'employé n'est rattachée à ce compte." });
        }

        if (Validate(request) is { } error) return BadRequest(new { message = error });
        if (!await db.Employees.AnyAsync(e => e.Id == id, ct))
        {
            return BadRequest(new { message = "Cet employé n'existe plus." });
        }

        var leave = new LeaveRequest
        {
            TenantId = tenantId,
            EmployeeId = id,
            Kind = KindOf(request),
            KindLabel = LabelOf(request),
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            Hours = request.Hours,
            Note = Clean(request.Note)
        };

        db.LeaveRequests.Add(leave);
        await db.SaveChangesAsync(ct);
        await NotifyAsync(leave, leaveSettings, ct);

        return Ok(await DtoAsync(leave.Id, ct));
    }

    /// <summary>
    /// The reasons the company has named itself on earlier requests, offered next to the
    /// built-in ones so « Deuil » is typed once.
    /// </summary>
    [HttpGet("motifs")]
    public async Task<ActionResult<List<string>>> Reasons(CancellationToken ct)
    {
        var labels = await db.LeaveRequests.AsNoTracking()
            .Where(l => l.KindLabel != null)
            .Select(l => l.KindLabel!)
            .Distinct()
            .ToListAsync(ct);
        return Ok(labels.OrderBy(l => l, StringComparer.Create(new System.Globalization.CultureInfo("fr-CA"), true)).ToList());
    }

    /// <summary>
    /// Changes a request — its reason, its dates, its hours — from its own window, whatever it
    /// stands at. An approved one taken from the hour bank has its movement follow.
    /// </summary>
    [HttpPut("{id:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<LeaveRequestDto>> Update(Guid id, SaveLeaveRequest request, CancellationToken ct)
    {
        var leave = await db.LeaveRequests.FirstOrDefaultAsync(l => l.Id == id, ct);
        if (leave is null) return NotFound();
        if (Validate(request) is { } error) return BadRequest(new { message = error });

        leave.Kind = KindOf(request);
        leave.KindLabel = LabelOf(request);
        leave.StartDate = request.StartDate;
        leave.EndDate = request.EndDate;
        leave.Hours = request.Hours;
        leave.Note = Clean(request.Note);
        leave.UpdatedAt = DateTimeOffset.UtcNow;

        if (leave.HourBankEntryId is { } entryId
            && await db.HourBankEntries.FirstOrDefaultAsync(h => h.Id == entryId, ct) is { } entry)
        {
            if (leave.Kind == LeaveKind.BanqueHeures && leave.Status == LeaveStatus.Approuve)
            {
                entry.Date = leave.StartDate;
                entry.Hours = -Math.Abs(leave.Hours ?? DefaultHours(leave));
                entry.Reason = $"Congé approuvé du {leave.StartDate:d MMMM yyyy} au {leave.EndDate:d MMMM yyyy}";
            }
            else
            {
                db.HourBankEntries.Remove(entry);
                leave.HourBankEntryId = null;
            }
        }
        else if (leave.Kind == LeaveKind.BanqueHeures && leave.Status == LeaveStatus.Approuve
                 && currentUser.TenantId is { } tenantId)
        {
            var added = new HourBankEntry
            {
                TenantId = tenantId,
                EmployeeId = leave.EmployeeId,
                Date = leave.StartDate,
                Hours = -Math.Abs(leave.Hours ?? DefaultHours(leave)),
                Reason = $"Congé approuvé du {leave.StartDate:d MMMM yyyy} au {leave.EndDate:d MMMM yyyy}",
                CreatedByUserId = currentUser.UserId
            };
            db.HourBankEntries.Add(added);
            leave.HourBankEntryId = added.Id;
        }

        await db.SaveChangesAsync(ct);
        return Ok(await DtoAsync(id, ct));
    }

    /// <summary>
    /// Approves or refuses. Approving a BanqueHeures leave takes the hours out of the bank in
    /// the same save as the decision, so the two can never disagree about whether they were
    /// spent.
    /// </summary>
    [HttpPost("{id:guid}/decision")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<LeaveRequestDto>> Decide(Guid id, DecideLeaveRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();

        var leave = await db.LeaveRequests.FirstOrDefaultAsync(l => l.Id == id, ct);
        if (leave is null) return NotFound();

        if (leave.Status == LeaveStatus.Annule)
        {
            return Conflict(new { message = "Cette demande a été annulée par l'employé." });
        }

        // Answering again is allowed — a refusal reconsidered is a normal Monday — but the hour
        // bank has to follow, which is why the old movement is taken back out first.
        if (leave.HourBankEntryId is { } previous)
        {
            var old = await db.HourBankEntries.FirstOrDefaultAsync(h => h.Id == previous, ct);
            if (old is not null) db.HourBankEntries.Remove(old);
            leave.HourBankEntryId = null;
        }

        leave.Status = request.Approve ? LeaveStatus.Approuve : LeaveStatus.Refuse;
        leave.DecidedByUserId = currentUser.UserId;
        leave.DecidedAt = DateTimeOffset.UtcNow;
        leave.DecisionNote = Clean(request.DecisionNote);
        leave.UpdatedAt = DateTimeOffset.UtcNow;

        if (request.Approve && leave.Kind == LeaveKind.BanqueHeures)
        {
            var hours = leave.Hours ?? DefaultHours(leave);

            var entry = new HourBankEntry
            {
                TenantId = tenantId,
                EmployeeId = leave.EmployeeId,
                Date = leave.StartDate,
                Hours = -Math.Abs(hours),
                Reason = $"Congé approuvé du {leave.StartDate:d MMMM yyyy} au {leave.EndDate:d MMMM yyyy}",
                CreatedByUserId = currentUser.UserId
            };

            db.HourBankEntries.Add(entry);
            leave.HourBankEntryId = entry.Id;
        }

        await db.SaveChangesAsync(ct);
        return Ok(await DtoAsync(id, ct));
    }

    /// <summary>
    /// Withdraws a request. The employee may withdraw their own while it is still waiting; a
    /// manager may withdraw any, which is how an approved holiday gets called off — and that
    /// puts banked hours back.
    /// </summary>
    [HttpPost("{id:guid}/annuler")]
    public async Task<ActionResult<LeaveRequestDto>> Cancel(Guid id, CancellationToken ct)
    {
        var leave = await db.LeaveRequests.FirstOrDefaultAsync(l => l.Id == id, ct);
        if (leave is null) return NotFound();

        if (!IsManager)
        {
            if (await MyEmployeeIdAsync(ct) != leave.EmployeeId) return Forbid();
            if (leave.Status != LeaveStatus.EnAttente)
            {
                return Conflict(new { message = "Cette demande a déjà été répondue. Parlez-en à votre employeur." });
            }
        }

        if (leave.HourBankEntryId is { } entryId)
        {
            var entry = await db.HourBankEntries.FirstOrDefaultAsync(h => h.Id == entryId, ct);
            if (entry is not null) db.HourBankEntries.Remove(entry);
            leave.HourBankEntryId = null;
        }

        leave.Status = LeaveStatus.Annule;
        leave.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(await DtoAsync(id, ct));
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Roles = Roles.Owner)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var leave = await db.LeaveRequests.FirstOrDefaultAsync(l => l.Id == id, ct);
        if (leave is null) return NotFound();

        if (leave.HourBankEntryId is { } entryId)
        {
            var entry = await db.HourBankEntries.FirstOrDefaultAsync(h => h.Id == entryId, ct);
            if (entry is not null) db.HourBankEntries.Remove(entry);
        }

        db.LeaveRequests.Remove(leave);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    // ---- Helpers ----

    private bool IsManager =>
        User.IsInRole(nameof(UserRole.TenantAdmin))
        || User.IsInRole(nameof(UserRole.ProjectManager))
        || User.IsInRole(nameof(UserRole.SuperAdmin));

    /// <param name="Forbidden">True when a request asked about somebody it has no business asking about.</param>
    private readonly record struct Scope(Guid? EmployeeId, bool Forbidden);

    private async Task<Scope> ScopeAsync(Guid? asked, CancellationToken ct)
    {
        if (IsManager) return new Scope(asked, false);

        // Not an error when an employee asks about somebody else — they simply get their own.
        // The alternative tells them whose file they failed to open.
        var mine = await MyEmployeeIdAsync(ct);
        return mine is null ? new Scope(null, true) : new Scope(mine, false);
    }

    private async Task<Guid?> MyEmployeeIdAsync(CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return null;

        return await db.Employees.AsNoTracking()
            .Where(e => e.UserId == userId)
            .Select(e => (Guid?)e.Id)
            .FirstOrDefaultAsync(ct);
    }

    private async Task<LeaveRequestDto> DtoAsync(Guid id, CancellationToken ct) =>
        await db.LeaveRequests.AsNoTracking().Where(l => l.Id == id).Select(Projection()).FirstAsync(ct);

    private static System.Linq.Expressions.Expression<Func<LeaveRequest, LeaveRequestDto>> Projection() =>
        l => new LeaveRequestDto(
            l.Id,
            l.EmployeeId,
            l.Employee!.FirstName + " " + l.Employee!.LastName,
            l.Kind,
            l.StartDate,
            l.EndDate,
            l.Hours,
            l.Note,
            l.Status,
            l.DecidedAt,
            l.DecisionNote,
            l.EndDate.DayNumber - l.StartDate.DayNumber + 1,
            l.CreatedAt,
            l.KindLabel);

    /// <summary>A reason named by the company is an Autre with its own words.</summary>
    private static LeaveKind KindOf(SaveLeaveRequest r) =>
        Clean(r.KindLabel) is not null ? LeaveKind.Autre : r.Kind;

    private static string? LabelOf(SaveLeaveRequest r) => Clean(r.KindLabel);

    /// <summary>
    /// Eight hours a day when nobody said otherwise. A guess, and the screen says so — but a
    /// bank that comes out at zero because the field was left blank is worse than a guess.
    /// </summary>
    private static decimal DefaultHours(LeaveRequest leave) =>
        (leave.EndDate.DayNumber - leave.StartDate.DayNumber + 1) * 8m;

    private static string? Validate(SaveLeaveRequest r)
    {
        if (r.EndDate < r.StartDate) return "La fin du congé ne peut pas précéder son début.";
        if (r.EndDate.DayNumber - r.StartDate.DayNumber > 366) return "Un congé ne peut pas durer plus d'un an.";
        if (r.Hours is { } hours && (hours <= 0 || hours > 2000m)) return "Le nombre d'heures doit être réaliste.";
        if (r.KindLabel is { } label && label.Trim().Length > 60) return "Le motif ne peut pas dépasser 60 caractères.";
        return null;
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>
    /// Tells the people the company named that a request is waiting. Never throws: a message
    /// that cannot leave must not cost the employee their request.
    /// </summary>
    private async Task NotifyAsync(LeaveRequest leave, Domain.BillingSettings? settings, CancellationToken ct)
    {
        try
        {
            var emails = new List<string>(settings?.LeaveRequestEmails ?? []);
            var ids = settings?.LeaveRequestEmployeeIds ?? [];
            if (ids.Count > 0)
            {
                emails.AddRange(await db.Employees.AsNoTracking()
                    .Where(e => ids.Contains(e.Id) && e.IsActive)
                    .Select(e => e.Email)
                    .ToListAsync(ct));
            }
            emails = JobApplicationNotifier.CleanEmails(emails);
            if (emails.Count == 0)
            {
                var company = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
                    .Where(t => t.Id == leave.TenantId).Select(t => t.ContactEmail).FirstOrDefaultAsync(ct);
                if (!string.IsNullOrWhiteSpace(company)) emails.Add(company.Trim());
            }
            if (emails.Count == 0) return;

            var who = await db.Employees.AsNoTracking()
                .Where(e => e.Id == leave.EmployeeId)
                .Select(e => e.FirstName + " " + e.LastName)
                .FirstOrDefaultAsync(ct) ?? "Un employé";
            var companyName = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
                .Where(t => t.Id == leave.TenantId).Select(t => t.Name).FirstOrDefaultAsync(ct) ?? "Vexta";

            static string H(string? v) => System.Net.WebUtility.HtmlEncode(v ?? "");
            var dates = leave.StartDate == leave.EndDate
                ? leave.StartDate.ToString("d MMMM yyyy", new System.Globalization.CultureInfo("fr-CA"))
                : $"{leave.StartDate.ToString("d MMMM yyyy", new System.Globalization.CultureInfo("fr-CA"))} au {leave.EndDate.ToString("d MMMM yyyy", new System.Globalization.CultureInfo("fr-CA"))}";
            var body =
                $"<p><strong>{H(who)}</strong> demande un congé : {H(dates)}.</p>" +
                (string.IsNullOrWhiteSpace(leave.Note) ? "" : $"<p>{H(leave.Note)}</p>") +
                $"<p><a href=\"{FrontendUrl}/ressources-humaines?section=conges\">Répondre à la demande dans Vexta</a></p>";

            await mailgun.SendWithAttachmentsAsync(
                emails[0], companyName, $"Demande de congé — {who}", body, emails.Skip(1).ToList(), [], ct, companyName);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not tell tenant {TenantId} about leave {LeaveId}", leave.TenantId, leave.Id);
        }
    }
}

/// <summary>Whether employees may ask for leave, and who is e-mailed each request.</summary>
public record LeaveSettingsDto(bool Enabled, List<string>? Emails, List<Guid>? EmployeeIds);
