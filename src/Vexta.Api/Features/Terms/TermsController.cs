using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Terms;

/// <summary>
/// Whether this company has accepted the terms of use in force, and accepting them.
///
/// A company accepts once per version, through its administrator. Until it has, the app shows
/// the terms to the administrator before anything else, and tells everyone else to wait.
/// </summary>
[ApiController]
[Route("api/conditions")]
[Authorize]
public class TermsController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<TermsStatusDto>> Status(CancellationToken ct)
    {
        var current = await TermsOfService.CurrentVersionAsync(db, ct);
        var applies = await AppliesAsync(ct);
        if (!applies) return Ok(new TermsStatusDto(current, null, null, null, false, false));

        var last = await db.TermsAcceptances.AsNoTracking()
            .Where(t => t.TenantId == currentUser.TenantId)
            .OrderByDescending(t => t.AcceptedAt)
            .FirstOrDefaultAsync(ct);

        var mustAccept = last?.Version != current;
        return Ok(new TermsStatusDto(
            current,
            last?.Version,
            last?.AcceptedAt,
            last?.AcceptedByName,
            mustAccept,
            CanAccept()));
    }

    [HttpPost("accepter")]
    public async Task<ActionResult<TermsStatusDto>> Accept(AcceptTermsRequest request, CancellationToken ct)
    {
        if (!await AppliesAsync(ct)) return BadRequest(new { message = "Aucune entreprise à engager." });
        if (!CanAccept())
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                message = "Seul un administrateur de l'entreprise peut accepter les conditions d'utilisation."
            });
        }

        if (request.Version != await TermsOfService.CurrentVersionAsync(db, ct))
        {
            return BadRequest(new { message = "Les conditions ont changé : relisez la version en vigueur." });
        }

        await TermsRecords.RecordAsync(db, currentUser.TenantId!.Value, currentUser.UserId!.Value, HttpContext, ct);
        return await Status(ct);
    }

    /// <summary>
    /// The text in force, for the public page, sign-up and the acceptance window. Sections are
    /// null while the built-in text is in force: the web app has it already.
    /// </summary>
    [HttpGet("texte")]
    [AllowAnonymous]
    public async Task<ActionResult<TermsTextDto>> Text(CancellationToken ct)
    {
        var latest = await db.TermsDocuments.AsNoTracking()
            .OrderByDescending(d => d.PublishedAt)
            .FirstOrDefaultAsync(ct);
        if (latest is null) return Ok(new TermsTextDto(TermsOfService.BuiltInVersion, null, null));
        return Ok(new TermsTextDto(latest.Version, latest.UpdatedAt, TermsSections.Read(latest.SectionsJson)));
    }

    /// <summary>A business: the terms are what a company agrees to. Not when impersonating.</summary>
    private async Task<bool> AppliesAsync(CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId || currentUser.UserId is null) return false;
        if (currentUser.IsImpersonating || currentUser.IsClient) return false;
        return await db.Tenants.IgnoreQueryFilters().AsNoTracking()
            .AnyAsync(t => t.Id == tenantId && t.Kind == TenantKind.Business, ct);
    }

    private bool CanAccept() => currentUser.Role is UserRole.TenantAdmin;
}

/// <summary>Writes an acceptance, with what can later prove it.</summary>
public static class TermsRecords
{
    public static async Task RecordAsync(
        VextaDbContext db, Guid tenantId, Guid userId, HttpContext? http, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.FirstName, u.LastName, u.Email })
            .FirstOrDefaultAsync(ct);

        var version = await TermsOfService.CurrentVersionAsync(db, ct);
        var agent = http?.Request.Headers.UserAgent.ToString();
        db.TermsAcceptances.Add(new TermsAcceptance
        {
            TenantId = tenantId,
            UserId = userId,
            Version = version,
            IpAddress = http?.Connection.RemoteIpAddress?.ToString(),
            UserAgent = string.IsNullOrEmpty(agent) ? null : agent.Length > 500 ? agent[..500] : agent,
            AcceptedByName = user is null ? null : $"{user.FirstName} {user.LastName}".Trim(),
            AcceptedByEmail = user?.Email
        });
        await db.SaveChangesAsync(ct);
    }

    /// <summary>The refusal a business sign-up gets without the current version ticked.</summary>
    public static async Task<string?> RefusalAsync(VextaDbContext db, string? acceptedVersion, CancellationToken ct = default) =>
        acceptedVersion == await TermsOfService.CurrentVersionAsync(db, ct)
            ? null
            : "Lisez et acceptez les conditions d'utilisation pour créer une entreprise.";
}

public record AcceptTermsRequest(string Version);

/// <param name="MustAccept">The company has not accepted the version in force.</param>
/// <param name="CanAccept">This person may accept for the company (its administrator).</param>
public record TermsStatusDto(
    string CurrentVersion,
    string? AcceptedVersion,
    DateTimeOffset? AcceptedAt,
    string? AcceptedBy,
    bool MustAccept,
    bool CanAccept);

public record TermsSectionDto(string Title, IReadOnlyList<string> Paragraphs);

/// <param name="Sections">Null while the web app's built-in text is in force.</param>
public record TermsTextDto(string Version, DateTimeOffset? UpdatedAt, IReadOnlyList<TermsSectionDto>? Sections);

public static class TermsSections
{
    private static readonly System.Text.Json.JsonSerializerOptions Json = new(System.Text.Json.JsonSerializerDefaults.Web);

    public static IReadOnlyList<TermsSectionDto> Read(string json) =>
        System.Text.Json.JsonSerializer.Deserialize<List<TermsSectionDto>>(json, Json) ?? [];

    public static string Write(IEnumerable<TermsSectionDto> sections) =>
        System.Text.Json.JsonSerializer.Serialize(sections, Json);
}
