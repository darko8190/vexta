using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Terms;

/// <param name="NewVersion">
/// True: a new version, which every company accepts again. False: a correction of the version
/// in force (a typo, a clearer word), kept under the same version.
/// </param>
public record PublishTermsRequest(IReadOnlyList<TermsSectionDto> Sections, bool NewVersion);

/// <summary>The super admin writing and publishing the terms of use.</summary>
[ApiController]
[Route("api/admin/conditions")]
[Authorize(Roles = Roles.Platform)]
public class AdminTermsController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<TermsTextDto>> Publish(PublishTermsRequest request, CancellationToken ct)
    {
        var sections = (request.Sections ?? [])
            .Select(s => new TermsSectionDto(
                (s.Title ?? "").Trim(),
                (s.Paragraphs ?? []).Select(p => (p ?? "").Trim()).Where(p => p.Length > 0).ToList()))
            .Where(s => s.Title.Length > 0 || s.Paragraphs.Count > 0)
            .ToList();
        if (sections.Count == 0) return BadRequest(new { message = "Les conditions ne peuvent pas être vides." });
        if (sections.Any(s => s.Title.Length == 0)) return BadRequest(new { message = "Chaque section a besoin d'un titre." });
        if (sections.Any(s => s.Title.Length > 300)) return BadRequest(new { message = "Un titre fait au plus 300 caractères." });

        var json = TermsSections.Write(sections);
        var name = await db.Users.AsNoTracking()
            .Where(u => u.Id == currentUser.UserId)
            .Select(u => (u.FirstName + " " + u.LastName).Trim())
            .FirstOrDefaultAsync(ct);
        var now = DateTimeOffset.UtcNow;

        var latest = await db.TermsDocuments.OrderByDescending(d => d.PublishedAt).FirstOrDefaultAsync(ct);
        if (!request.NewVersion)
        {
            if (latest is null)
            {
                // The first publication of the built-in text, corrected: same version, so nobody
                // has to accept again.
                latest = new TermsDocument { Version = TermsOfService.BuiltInVersion, SectionsJson = json, PublishedByName = name };
                db.TermsDocuments.Add(latest);
            }
            else
            {
                latest.SectionsJson = json;
                latest.UpdatedAt = now;
                latest.PublishedByName = name;
            }
        }
        else
        {
            var day = now.ToString("yyyy-MM-dd");
            var taken = await db.TermsDocuments.AsNoTracking()
                .Where(d => d.Version.StartsWith(day))
                .Select(d => d.Version)
                .ToListAsync(ct);
            if (TermsOfService.BuiltInVersion.StartsWith(day)) taken.Add(TermsOfService.BuiltInVersion);
            var count = 1;
            while (taken.Contains($"{day}.{count}")) count++;

            latest = new TermsDocument
            {
                Version = $"{day}.{count}",
                SectionsJson = json,
                PublishedAt = now,
                UpdatedAt = now,
                PublishedByName = name
            };
            db.TermsDocuments.Add(latest);
        }

        await db.SaveChangesAsync(ct);
        return Ok(new TermsTextDto(latest.Version, latest.UpdatedAt, sections));
    }
}
