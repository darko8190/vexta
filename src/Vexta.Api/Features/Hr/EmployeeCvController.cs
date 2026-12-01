using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Features.Personal;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Hr;

/// <param name="KeptByEmployee">
/// The person wrote it in their own space: it is read from there, kept up to date by them, and
/// cannot be changed from the file.
/// </param>
public record EmployeeCvDto(
    PersonalProfileDto Profile,
    bool KeptByEmployee,
    bool HasAccount,
    DateTimeOffset? RequestedAt);

/// <summary>
/// One CV per person, with the fields of the CV a person writes in their own space.
///
/// Somebody who has written theirs is read from there, live: what they change shows here the
/// moment they save it, and nothing is copied that could fall behind. For somebody who has not,
/// the company fills the same form, kept on the employee's file — and can ask them to write
/// their own instead.
/// </summary>
[ApiController]
[Route("api/rh/employes/{employeeId:guid}/cv-complet")]
[StaffOnly]
[Authorize(Roles = Roles.Managers)]
[RequireActiveSubscription]
public class EmployeeCvController(
    VextaDbContext db,
    IMailgunService mailgun,
    IConfiguration configuration,
    ILogger<EmployeeCvController> logger) : ControllerBase
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private string FrontendUrl => configuration["Frontend:BaseUrl"]?.TrimEnd('/') ?? "http://localhost:3000";

    [HttpGet]
    public async Task<ActionResult<EmployeeCvDto>> Get(Guid employeeId, CancellationToken ct)
    {
        var employee = await db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee is null) return NotFound();

        if (await OwnCvAsync(employee, ct) is { } own)
        {
            var dto = await PersonalProfileController.ToDtoAsync(
                db, employee.FirstName, employee.LastName, employee.Email, own, ct);
            return Ok(new EmployeeCvDto(dto, true, true, employee.CvRequestedAt));
        }

        var kept = await KeptProfileAsync(employee, ct);
        var result = await PersonalProfileController.ToDtoAsync(
            db, employee.FirstName, employee.LastName, employee.Email, kept, ct);
        return Ok(new EmployeeCvDto(result, false, employee.UserId is not null, employee.CvRequestedAt));
    }

    [HttpPut]
    public async Task<ActionResult<EmployeeCvDto>> Save(Guid employeeId, SavePersonalProfileRequest request, CancellationToken ct)
    {
        var employee = await db.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee is null) return NotFound();
        if (await OwnCvAsync(employee, ct) is not null)
            return Conflict(new { message = "Cette personne tient son CV elle-même : il se modifie dans son espace." });
        if (PersonalProfileController.Problem(request) is { } problem) return BadRequest(new { message = problem });

        employee.CvJson = JsonSerializer.Serialize(request, Json);
        employee.CvUpdatedAt = DateTimeOffset.UtcNow;
        employee.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return await Get(employeeId, ct);
    }

    /// <summary>
    /// Asks the person, by e-mail, to write their CV in their own space. Once they do, it is the
    /// one this file shows.
    /// </summary>
    [HttpPost("demande")]
    public async Task<ActionResult<EmployeeCvDto>> Request(Guid employeeId, CancellationToken ct)
    {
        var employee = await db.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee is null) return NotFound();
        if (string.IsNullOrWhiteSpace(employee.Email))
            return BadRequest(new { message = "Ajoutez un courriel à la fiche pour faire la demande." });

        var company = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
            .Where(t => t.Id == employee.TenantId).Select(t => t.Name).FirstOrDefaultAsync(ct) ?? "Votre employeur";
        var link = $"{FrontendUrl}/mon-cv";
        var name = System.Net.WebUtility.HtmlEncode(employee.FirstName);
        var from = System.Net.WebUtility.HtmlEncode(company);
        var account = employee.UserId is null
            ? "<p>Vous n'avez pas encore de compte : créez-le avec cette adresse courriel, votre CV sera relié à votre fiche.</p>"
            : "";

        try
        {
            await mailgun.SendAsync(
                employee.Email, $"{employee.FirstName} {employee.LastName}",
                $"{company} vous demande de remplir votre CV",
                $"<p>Bonjour {name},</p><p>{from} vous demande de remplir votre CV dans Vexta. "
                + "Il restera le vôtre : vous le tenez à jour, et votre fiche d'employé le suit d'elle-même.</p>"
                + account
                + $"<p><a href=\"{link}\">Remplir mon CV</a></p>",
                ct, company);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning(error, "La demande de CV à l'employé {Employee} n'a pas pu partir", employeeId);
            return StatusCode(StatusCodes.Status502BadGateway, new { message = "Le courriel n'a pas pu être envoyé. Réessayez dans un instant." });
        }

        employee.CvRequestedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return await Get(employeeId, ct);
    }

    /// <summary>The person's own CV, when they have an account and have written something on it.</summary>
    private async Task<PersonalProfile?> OwnCvAsync(Employee employee, CancellationToken ct)
    {
        if (employee.UserId is not { } userId) return null;
        var profile = await PersonalProfileController.LoadAsync(db, userId, ct);
        if (profile is null) return null;
        return CvModel.From(employee.FirstName, employee.LastName, employee.Email, profile, null).HasContent ? profile : null;
    }

    /// <summary>
    /// The CV the company keeps, rebuilt as a profile so it reads exactly like a person's own.
    /// Before the first save, the older CV entries of the file stand in for it.
    /// </summary>
    private async Task<PersonalProfile?> KeptProfileAsync(Employee employee, CancellationToken ct)
    {
        if (employee.CvJson is { } json && JsonSerializer.Deserialize<SavePersonalProfileRequest>(json, Json) is { } saved)
        {
            var resume = saved.ResumeMediaAssetId is { } assetId
                ? await db.MediaAssets.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(m => m.Id == assetId, ct)
                : null;
            var order = 0;
            return new PersonalProfile
            {
                UserId = Guid.Empty,
                Phone = saved.Phone,
                Headline = saved.Headline,
                Summary = saved.Summary,
                City = saved.City,
                Province = saved.Province,
                Country = saved.Country,
                Line1 = saved.Line1,
                Line2 = saved.Line2,
                PostalCode = saved.PostalCode,
                AvailableFrom = saved.AvailableFrom,
                Skills = saved.Skills,
                SpokenLanguages = saved.SpokenLanguages,
                WrittenLanguages = saved.WrittenLanguages,
                Languages = (saved.Languages ?? [])
                    .Select(l => new PersonalLanguage { Name = l.Name, Spoken = l.Spoken, Written = l.Written }).ToList(),
                ResumeMediaAssetId = resume?.Id,
                ResumeMediaAsset = resume,
                UpdatedAt = employee.CvUpdatedAt ?? employee.UpdatedAt,
                Experiences = (saved.Experiences ?? []).Where(x => !string.IsNullOrWhiteSpace(x.Title))
                    .Select(x => new PersonalExperience
                    {
                        Title = x.Title!.Trim(), Employer = x.Employer, Location = x.Location,
                        StartedOn = x.StartedOn, EndedOn = x.EndedOn, Description = x.Description, SortOrder = order++
                    }).ToList(),
                Education = (saved.Education ?? []).Where(x => !string.IsNullOrWhiteSpace(x.Program))
                    .Select(x => new PersonalEducation
                    {
                        Program = x.Program!.Trim(), School = x.School, CompletedYear = x.CompletedYear,
                        Notes = x.Notes, SortOrder = order++
                    }).ToList(),
                Credentials = (saved.Credentials ?? []).Where(x => !string.IsNullOrWhiteSpace(x.Name))
                    .Select(x => new PersonalCredential
                    {
                        Id = x.Id ?? Guid.NewGuid(), Kind = x.Kind, Name = x.Name.Trim(), StartedOn = x.StartedOn,
                        EndedOn = x.EndedOn, Note = x.Note, PhotoMediaAssetIds = x.PhotoMediaAssetIds ?? [], SortOrder = order++
                    }).ToList(),
            };
        }

        var entries = await db.EmployeeCvEntries.AsNoTracking()
            .Where(c => c.EmployeeId == employee.Id).OrderBy(c => c.SortOrder).ToListAsync(ct);
        if (entries.Count == 0) return null;

        var sort = 0;
        return new PersonalProfile
        {
            UserId = Guid.Empty,
            Skills = string.Join(", ", entries.Where(e => e.Kind == CvEntryKind.Competence).Select(e => e.Title)) is { Length: > 0 } skills ? skills : null,
            Experiences = entries.Where(e => e.Kind == CvEntryKind.Experience).Select(e => new PersonalExperience
            {
                Title = e.Title, Employer = e.Organization, StartedOn = e.StartOn, EndedOn = e.EndOn,
                Description = e.Description, SortOrder = sort++
            }).ToList(),
            Education = entries.Where(e => e.Kind == CvEntryKind.Formation).Select(e => new PersonalEducation
            {
                Program = e.Title, School = e.Organization, CompletedYear = e.EndOn?.Year, Notes = e.Description, SortOrder = sort++
            }).ToList(),
            UpdatedAt = employee.UpdatedAt,
        };
    }
}
