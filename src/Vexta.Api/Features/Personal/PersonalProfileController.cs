using System.Globalization;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuestPDF.Fluent;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Personal;

/// <summary>
/// Somebody's own CV, and the applications they have sent.
///
/// The one controller in the application that is not about a company. Any signed-in account
/// reaches it -- an employee of a contractor has a CV too, and the point of keeping it on the
/// person is that it follows them. There is no <c>StaffOnly</c> and no
/// <c>RequireActiveSubscription</c>: a CV is not something a company's plan pays for.
///
/// Every query names <c>currentUser.UserId</c>. These rows carry no tenant, so no query filter
/// stands behind this file -- the scoping here is the only scoping there is.
/// </summary>
[ApiController]
[Route("api/mon-profil")]
[Authorize]
public class PersonalProfileController(
    VextaDbContext db, ICurrentUserService currentUser, IPersonalCredentialSync credentialSync) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PersonalProfileDto>> Get(CancellationToken ct)
    {
        if (await PersonalViewer.UserIdAsync(db, currentUser, ct) is not { } userId) return Forbid();

        var account = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.FirstName, u.LastName, u.Email })
            .FirstOrDefaultAsync(ct);

        if (account is null) return NotFound();

        var profile = await LoadAsync(userId, ct);

        // A profile that has never been saved is answered as an empty one rather than a 404.
        // The screen's job is to be filled in, and "not found" would make the first visit an
        // error instead of a blank page.
        return Ok(await ToDtoAsync(account.FirstName, account.LastName, account.Email ?? "", profile, ct));
    }

    [HttpPut]
    public async Task<ActionResult<PersonalProfileDto>> Save(
        SavePersonalProfileRequest request, CancellationToken ct)
    {
        if (PersonalViewer.IsReadOnly(currentUser)) return StatusCode(StatusCodes.Status403Forbidden, new { message = PersonalViewer.ReadOnlyMessage });
        if (currentUser.UserId is not { } userId) return Forbid();
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });

        var asset = request.ResumeMediaAssetId;
        if (asset is { } assetId && !await OwnsAssetAsync(assetId, ct))
        {
            return BadRequest(new { message = "Ce fichier n'existe plus." });
        }

        var photoIds = (request.Credentials ?? []).SelectMany(c => c.PhotoMediaAssetIds ?? []).Distinct().ToList();
        foreach (var photoId in photoIds)
        {
            if (!await OwnsAssetAsync(photoId, ct)) return BadRequest(new { message = "Une photo n'existe plus." });
        }

        var profile = await db.PersonalProfiles
            .Include(p => p.Experiences)
            .Include(p => p.Education)
            .Include(p => p.Credentials)
            .FirstOrDefaultAsync(p => p.UserId == userId, ct);

        if (profile is null)
        {
            profile = new PersonalProfile { UserId = userId };
            db.PersonalProfiles.Add(profile);
        }

        profile.Phone = Clean(request.Phone);
        profile.Headline = Clean(request.Headline);
        profile.Summary = Clean(request.Summary);
        profile.City = Clean(request.City);
        profile.Province = Clean(request.Province);
        profile.Country = Clean(request.Country);
        if (request.AddressIncluded)
        {
            profile.Line1 = Clean(request.Line1);
            profile.Line2 = Clean(request.Line2);
            profile.PostalCode = Clean(request.PostalCode)?.ToUpperInvariant();
        }
        profile.AvailableFrom = request.AvailableFrom;
        // The old free-text list, kept while a screen still sends it: the cards replaced it.
        if (request.Skills is not null) profile.Skills = Clean(request.Skills);
        if (request.Languages is { } languages)
        {
            profile.Languages = languages
                .Where(l => !string.IsNullOrWhiteSpace(l.Name))
                .DistinctBy(l => l.Name.Trim().ToLowerInvariant())
                .Select(l => new PersonalLanguage { Name = l.Name.Trim(), Spoken = l.Spoken, Written = l.Written })
                .ToList();
            profile.SpokenLanguages = null;
            profile.WrittenLanguages = null;
        }
        else
        {
            profile.SpokenLanguages = Clean(request.SpokenLanguages);
            profile.WrittenLanguages = Clean(request.WrittenLanguages);
        }
        profile.ResumeMediaAssetId = asset;
        profile.UpdatedAt = DateTimeOffset.UtcNow;

        // Replaced whole, like the questions on a form: this is one screen saved in one press,
        // and reconciling row by row would mean deciding what a missing row means.
        db.PersonalExperiences.RemoveRange(profile.Experiences);
        db.PersonalEducation.RemoveRange(profile.Education);
        profile.Experiences.Clear();
        profile.Education.Clear();

        var order = 0;
        foreach (var experience in request.Experiences ?? [])
        {
            if (string.IsNullOrWhiteSpace(experience.Title)) continue;

            // Added through the set rather than the navigation: an entity reached through a
            // navigation with its key already set is read as an update of a row that was just
            // deleted, which is a concurrency failure rather than an insert.
            db.PersonalExperiences.Add(new PersonalExperience
            {
                UserId = userId,
                Title = experience.Title.Trim(),
                Employer = Clean(experience.Employer),
                Location = Clean(experience.Location),
                StartedOn = experience.StartedOn,
                EndedOn = experience.EndedOn,
                Description = Clean(experience.Description),
                SortOrder = order++
            });
        }

        order = 0;
        foreach (var education in request.Education ?? [])
        {
            if (string.IsNullOrWhiteSpace(education.Program)) continue;

            db.PersonalEducation.Add(new PersonalEducation
            {
                UserId = userId,
                Program = education.Program.Trim(),
                School = Clean(education.School),
                CompletedYear = education.CompletedYear,
                Notes = Clean(education.Notes),
                SortOrder = order++
            });
        }

        if (request.Credentials is { } credentials)
        {
            // Matched by id rather than replaced whole: each card has copies in the employee
            // files of the companies this person works for, and a new id would make them all
            // copy their photos again.
            // A snapshot: rows added below join the navigation as they are tracked.
            var before = profile.Credentials.ToList();
            var existing = before.ToDictionary(c => c.Id);
            var keptIds = new HashSet<Guid>();
            order = 0;
            foreach (var item in credentials)
            {
                if (string.IsNullOrWhiteSpace(item.Name)) continue;

                PersonalCredential row;
                if (item.Id is { } id && existing.TryGetValue(id, out var found) && keptIds.Add(id))
                {
                    row = found;
                }
                else
                {
                    row = new PersonalCredential { UserId = userId, Name = item.Name.Trim() };
                    db.PersonalCredentials.Add(row);
                }

                row.Kind = item.Kind;
                row.Name = item.Name.Trim();
                row.StartedOn = item.StartedOn;
                row.EndedOn = item.EndedOn;
                row.Note = Clean(item.Note);
                row.PhotoMediaAssetIds = (item.PhotoMediaAssetIds ?? []).Distinct().ToList();
                row.SortOrder = order++;
                row.UpdatedAt = DateTimeOffset.UtcNow;
            }

            db.PersonalCredentials.RemoveRange(before.Where(c => !keptIds.Contains(c.Id)));
        }

        await db.SaveChangesAsync(ct);

        if (request.Credentials is not null) await credentialSync.SyncAsync(userId, ct);

        return await Get(ct);
    }

    /// <summary>
    /// What this person has applied to, read from the candidate cards their applications
    /// created.
    ///
    /// Across tenants, which is why it selects only what the applicant already knows: the
    /// position they applied to, the company they applied to, where it stands and when. Nothing
    /// else on that card -- the company's own notes on them above all -- is theirs to read.
    /// </summary>
    [HttpGet("candidatures")]
    public async Task<ActionResult<List<MyApplicationDto>>> Applications(CancellationToken ct)
    {
        if (await PersonalViewer.UserIdAsync(db, currentUser, ct) is not { } userId) return Forbid();

        // Joined rather than navigated: Candidate carries a TenantId but no navigation to it,
        // and it should not grow one for this -- a candidate belongs to a company, it is not a
        // way to read one.
        var items = await db.Candidates.IgnoreQueryFilters().AsNoTracking()
            .Where(c => c.ApplicantUserId == userId)
            .Join(
                db.Tenants.IgnoreQueryFilters().AsNoTracking(),
                c => c.TenantId,
                t => t.Id,
                (c, t) => new { Candidate = c, Company = t })
            .OrderByDescending(row => row.Candidate.AppliedOn)
            .Select(row => new MyApplicationDto(
                row.Candidate.Id,
                row.Candidate.JobPostingId,
                row.Candidate.JobPosting == null
                    ? (row.Candidate.DesiredJobTitle ?? "Candidature")
                    : row.Candidate.JobPosting.Title,
                row.Company.Name,
                row.Company.Slug,
                row.Candidate.Status,
                row.Candidate.AppliedOn))
            .ToListAsync(ct);

        return Ok(items);
    }

    /// <summary>
    /// The CV as a document: what somebody prints, brings to an interview, or attaches to an
    /// email sent to a company that is not on Vexta at all.
    ///
    /// The same CV the companies here receive as text, set on paper -- one model renders both,
    /// so there is no version of this that says something the application did not.
    ///
    /// Refused while there is nothing on it but a name. A page with a name and a blank space
    /// under it is worse than no document: somebody would send it.
    /// </summary>
    [HttpGet("pdf")]
    public async Task<IActionResult> Pdf(CancellationToken ct)
    {
        if (await PersonalViewer.UserIdAsync(db, currentUser, ct) is not { } userId) return Forbid();

        var account = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.FirstName, u.LastName, u.Email })
            .FirstOrDefaultAsync(ct);

        if (account is null) return NotFound();

        var profile = await LoadAsync(userId, ct);
        if (profile is null)
        {
            return BadRequest(new { message = "Remplissez votre CV avant de le télécharger." });
        }

        // No covering note: that is written for one position and belongs to that application,
        // not to the CV somebody keeps.
        var cv = CvModel.From(account.FirstName, account.LastName, account.Email, profile, null);

        if (!cv.HasContent)
        {
            return BadRequest(new { message = "Remplissez votre CV avant de le télécharger." });
        }

        Response.Headers.ContentDisposition = $"inline; filename=\"{FileName(cv.Name)}\"";
        return File(new CvDocument(cv).GeneratePdf(), "application/pdf");
    }

    // ---- Helpers ----

    private Task<PersonalProfile?> LoadAsync(Guid userId, CancellationToken ct) => LoadAsync(db, userId, ct);

    /// <summary>A person's CV with everything on it. Shared with the employee file, which reads it.</summary>
    internal static Task<PersonalProfile?> LoadAsync(VextaDbContext db, Guid userId, CancellationToken ct) =>
        db.PersonalProfiles.IgnoreQueryFilters().AsNoTracking()
            .Include(p => p.Experiences.OrderBy(x => x.SortOrder))
            .Include(p => p.Education.OrderBy(x => x.SortOrder))
            .Include(p => p.Credentials.OrderBy(x => x.SortOrder))
            .Include(p => p.ResumeMediaAsset)
            .FirstOrDefaultAsync(p => p.UserId == userId, ct);

    /// <summary>
    /// Whether that file is one this person uploaded. The id arrives from the browser, and a CV
    /// pointing at somebody else's file would put its name on this person's applications.
    ///
    /// Scoped by the tenant the account belongs to, which for a personal account is its own
    /// space: that is where its uploads live.
    /// </summary>
    private async Task<bool> OwnsAssetAsync(Guid assetId, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return false;

        return await db.MediaAssets.IgnoreQueryFilters()
            .AnyAsync(m => m.Id == assetId && m.TenantId == tenantId, ct);
    }

    private Task<PersonalProfileDto> ToDtoAsync(
        string firstName, string lastName, string email, PersonalProfile? profile, CancellationToken ct) =>
        ToDtoAsync(db, firstName, lastName, email, profile, ct);

    /// <summary>The CV as the screen reads it. Shared with the employee file.</summary>
    internal static async Task<PersonalProfileDto> ToDtoAsync(
        VextaDbContext db, string firstName, string lastName, string email, PersonalProfile? profile, CancellationToken ct)
    {
        var photoIds = profile?.Credentials.SelectMany(c => c.PhotoMediaAssetIds).Distinct().ToList() ?? [];
        var names = photoIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await db.MediaAssets.IgnoreQueryFilters().AsNoTracking()
                .Where(m => photoIds.Contains(m.Id))
                .ToDictionaryAsync(m => m.Id, m => m.FileName, ct);

        var credentials = profile?.Credentials
            .Select(c => new PersonalCredentialDto(
                c.Id, c.Kind, c.Name, c.StartedOn, c.EndedOn, c.Note,
                c.PhotoMediaAssetIds
                    .Where(names.ContainsKey)
                    .Select(id => new PersonalCredentialPhotoDto(id, names[id]))
                    .ToList(),
                c.SortOrder))
            .ToList() ?? [];

        var languages = (profile is null
                ? []
                : profile.Languages.Count > 0
                    ? profile.Languages
                    : PersonalLanguage.FromLists(profile.SpokenLanguages, profile.WrittenLanguages))
            .Select(l => new PersonalLanguageDto(l.Name, l.Spoken, l.Written))
            .ToList();

        return ToDto(firstName, lastName, email, profile) with { Credentials = credentials, Languages = languages };
    }

    private static PersonalProfileDto ToDto(
        string firstName, string lastName, string email, PersonalProfile? profile)
    {
        var experiences = profile?.Experiences
            .Select(x => new PersonalExperienceDto(
                x.Id, x.Title, x.Employer, x.Location, x.StartedOn, x.EndedOn, x.Description, x.SortOrder))
            .ToList() ?? [];

        var education = profile?.Education
            .Select(x => new PersonalEducationDto(
                x.Id, x.Program, x.School, x.CompletedYear, x.Notes, x.SortOrder))
            .ToList() ?? [];

        var missing = new List<string>();
        if (string.IsNullOrWhiteSpace(profile?.Phone)) missing.Add("un numéro de téléphone");
        if (experiences.Count == 0 && profile?.ResumeMediaAssetId is null)
        {
            missing.Add("une expérience de travail ou un CV téléversé");
        }

        return new PersonalProfileDto(
            firstName,
            lastName,
            email,
            profile?.Phone,
            profile?.Headline,
            profile?.Summary,
            profile?.City,
            profile?.Province,
            profile?.Country,
            profile?.AvailableFrom,
            profile?.Skills,
            profile?.ResumeMediaAssetId,
            profile?.ResumeMediaAsset?.FileName,
            experiences,
            education,
            missing.Count == 0,
            missing,
            profile is not null && CvModel.From(firstName, lastName, email, profile, null).HasContent,
            profile?.UpdatedAt,
            profile?.SpokenLanguages,
            profile?.WrittenLanguages,
            profile?.Line1,
            profile?.Line2,
            profile?.PostalCode);
    }

    internal static string? Problem(SavePersonalProfileRequest r)
    {
        if (r.Phone is { Length: > 40 }) return "Le téléphone ne peut pas dépasser 40 caractères.";
        if (r.Headline is { Length: > 200 }) return "Le titre ne peut pas dépasser 200 caractères.";
        if (r.Summary is { Length: > 4000 }) return "Le résumé ne peut pas dépasser 4000 caractères.";
        if (r.Skills is { Length: > 2000 }) return "Les compétences ne peuvent pas dépasser 2000 caractères.";
        if (r.SpokenLanguages is { Length: > 500 } || r.WrittenLanguages is { Length: > 500 })
        {
            return "La liste des langues ne peut pas dépasser 500 caractères.";
        }

        // Twenty jobs and ten diplomas is already a long career written out in full. Past that
        // it is a paste, and every row is storage somebody else pays for.
        if (r.Experiences is { Count: > 20 }) return "Vingt expériences au maximum.";
        if (r.Education is { Count: > 10 }) return "Dix formations au maximum.";
        if (r.Credentials is { Count: > 30 }) return "Trente cartes au maximum.";
        if (r.Languages is { Count: > 20 }) return "Vingt langues au maximum.";
        if (r.Languages?.Any(l => l.Name is { Length: > 60 }) == true) return "Un nom de langue est trop long.";

        foreach (var credential in r.Credentials ?? [])
        {
            if (credential.Name is { Length: > 200 }) return "Un nom de carte est trop long.";
            if (credential.Note is { Length: > 1000 }) return "Une note de carte dépasse 1000 caractères.";
            if (credential.PhotoMediaAssetIds is { Count: > 6 }) return "Six photos par carte au maximum.";
            if (credential is { StartedOn: { } from, EndedOn: { } to } && to < from)
            {
                return "La date de fin d'une carte précède sa date de début.";
            }
        }

        foreach (var experience in r.Experiences ?? [])
        {
            if (experience.Title is { Length: > 200 }) return "Un titre de poste est trop long.";
            if (experience is { StartedOn: { } start, EndedOn: { } end } && end < start)
            {
                return "Une date de fin précède sa date de début.";
            }
        }

        foreach (var education in r.Education ?? [])
        {
            if (education.Program is { Length: > 200 }) return "Un nom de formation est trop long.";
            if (education.CompletedYear is { } year && (year < 1950 || year > DateTime.UtcNow.Year + 10))
            {
                return "Une année de formation est hors de l'ordinaire.";
            }
        }

        return null;
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>
    /// "CV-Marc-Belanger.pdf". Accents folded and anything else dropped: the name comes from a
    /// text box, and a Content-Disposition filename carrying an accent or a quotation mark
    /// arrives mangled, renamed or not at all, depending on the browser.
    /// </summary>
    private static string FileName(string name)
    {
        var folded = name.Normalize(NormalizationForm.FormD)
            .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark);

        var safe = new StringBuilder();
        foreach (var c in folded)
        {
            if (char.IsAsciiLetterOrDigit(c)) safe.Append(c);
            else if (safe.Length > 0 && safe[^1] != '-') safe.Append('-');
        }

        var trimmed = safe.ToString().Trim('-');
        return trimmed.Length == 0 ? "CV.pdf" : $"CV-{trimmed}.pdf";
    }
}
