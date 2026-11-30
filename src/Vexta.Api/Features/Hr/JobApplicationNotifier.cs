using System.Net;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Hr;

/// <summary>
/// Tells the company a job application arrived: the posting's own recipients, else the
/// company's default ones (Paramètres › Emplois), else the company's courriel.
/// </summary>
public static class JobApplicationNotifier
{
    public static List<string> CleanEmails(IEnumerable<string>? emails) =>
        [.. (emails ?? [])
            .Select(e => e?.Trim() ?? "")
            .Where(e => e.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(20)];

    /// <summary>The first address that is not one, or null.</summary>
    public static string? BadEmail(IEnumerable<string>? emails) =>
        CleanEmails(emails).FirstOrDefault(e =>
            e.Length > 256 || !System.Text.RegularExpressions.Regex.IsMatch(e, @"^[^@\s]+@[^@\s]+\.[^@\s]+$"));

    public static async Task<List<string>> RecipientsAsync(
        VextaDbContext db, Guid tenantId, Guid? jobPostingId, CancellationToken ct)
    {
        List<string> emails = [];
        List<Guid> employeeIds = [];

        var job = jobPostingId is { } id
            ? await db.JobPostings.IgnoreQueryFilters().AsNoTracking()
                .Where(j => j.Id == id && j.TenantId == tenantId)
                .Select(j => new { j.ApplicationEmails, j.ApplicationEmployeeIds })
                .FirstOrDefaultAsync(ct)
            : null;

        if (job is not null && (job.ApplicationEmails is not null || job.ApplicationEmployeeIds is not null))
        {
            emails = job.ApplicationEmails ?? [];
            employeeIds = job.ApplicationEmployeeIds ?? [];
        }
        else
        {
            var settings = await db.BillingSettings.IgnoreQueryFilters().AsNoTracking()
                .Where(b => b.TenantId == tenantId)
                .Select(b => new { b.JobApplicationEmails, b.JobApplicationEmployeeIds })
                .FirstOrDefaultAsync(ct);
            emails = settings?.JobApplicationEmails ?? [];
            employeeIds = settings?.JobApplicationEmployeeIds ?? [];
        }

        var all = new List<string>(emails);
        if (employeeIds.Count > 0)
        {
            all.AddRange(await db.Employees.IgnoreQueryFilters().AsNoTracking()
                .Where(e => e.TenantId == tenantId && employeeIds.Contains(e.Id) && e.IsActive && e.Email != "")
                .Select(e => e.Email)
                .ToListAsync(ct));
        }

        all = CleanEmails(all);
        if (all.Count == 0)
        {
            var company = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
                .Where(t => t.Id == tenantId).Select(t => t.ContactEmail).FirstOrDefaultAsync(ct);
            if (!string.IsNullOrWhiteSpace(company)) all.Add(company.Trim());
        }
        return all;
    }

    /// <summary>Never throws: an e-mail that cannot leave must not cost an applicant their application.</summary>
    public static async Task NotifyAsync(
        VextaDbContext db, IMailgunService mailgun, ILogger logger, string frontendUrl,
        Candidate candidate, string jobTitle, CancellationToken ct)
    {
        try
        {
            var recipients = await RecipientsAsync(db, candidate.TenantId, candidate.JobPostingId, ct);
            if (recipients.Count == 0) return;
            var company = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
                .Where(t => t.Id == candidate.TenantId).Select(t => t.Name).FirstOrDefaultAsync(ct) ?? "Vexta";

            var name = $"{candidate.FirstName} {candidate.LastName}".Trim();
            static string H(string? v) => WebUtility.HtmlEncode(v ?? "");
            var body =
                $"<p>Nouvelle candidature pour <strong>{H(jobTitle)}</strong>.</p>" +
                $"<p>{H(name)}<br>{H(candidate.Email)}" + (string.IsNullOrWhiteSpace(candidate.Phone) ? "" : $"<br>{H(candidate.Phone)}") + "</p>" +
                $"<p><a href=\"{frontendUrl}/ressources-humaines?section=candidats&amp;candidat={candidate.Id}\">Voir la candidature et le CV dans Vexta</a></p>";

            var first = recipients[0];
            await mailgun.SendWithAttachmentsAsync(
                first, company, $"Candidature : {jobTitle} — {name}", body, recipients.Skip(1).ToList(), [], ct, company);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not tell tenant {TenantId} about application {CandidateId}", candidate.TenantId, candidate.Id);
        }
    }
}
