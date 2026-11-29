using System.Globalization;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Projects;

/// <summary>Where the work stands once the employee leaves.</summary>
public enum WorkReportOutcome
{
    /// <summary>The job is done.</summary>
    Termine,
    /// <summary>I am coming back to finish it.</summary>
    JeReviens,
    /// <summary>Somebody else has to come back.</summary>
    QuelquUnRevient
}

public record WorkReportMaterial(Guid? ProductId, string? Description, decimal Quantity);
public record WorkReportEquipment(Guid? EquipmentId, string? Name, decimal Quantity);
public record WorkReportExpense(Guid ExpenseTypeId, string Name, decimal Cost);
public record WorkReportAnswer(Guid QuestionId, string? Value);

/// <param name="HoursFromPunch">
/// The hours were punched: the form asks none, and the punch just closed holds them.
/// </param>
public record SubmitWorkReportRequest(
    Guid? ProjectTaskId,
    DateOnly Date,
    TimeOnly? StartTime,
    TimeOnly? EndTime,
    bool HoursFromPunch,
    IReadOnlyList<WorkReportMaterial>? Materials,
    IReadOnlyList<WorkReportEquipment>? Equipment,
    IReadOnlyList<WorkReportExpense>? Expenses,
    WorkReportOutcome Outcome,
    string? Note,
    IReadOnlyList<WorkReportAnswer>? Answers);

public record WorkReportResultDto(int Lines, bool TaskFinished);

/// <summary>
/// The work form of Paramètres › Projets › Assignations: the employee answers a few questions
/// at the end of the job — how long, what material, which equipment, what was spent, whether it
/// is done — and every answer lands in its section of the project, filed under their name.
/// </summary>
[ApiController]
[Route("api/projects/{projectId:guid}/rapport-travail")]
[StaffOnly]
[Authorize(Roles = Roles.Staff)]
[RequireActiveSubscription]
public class WorkReportsController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpPost]
    [RequireBusinessTenant]
    public async Task<ActionResult<WorkReportResultDto>> Submit(Guid projectId, SubmitWorkReportRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        var project = await db.Projects.AsNoTracking().Where(p => p.Id == projectId)
            .Select(p => new { p.Status }).FirstOrDefaultAsync(ct);
        if (project is null) return NotFound();
        if (ProjectLock.Problem(project.Status) is { } locked) return BadRequest(new { message = locked });

        var me = await db.Employees.AsNoTracking().Where(e => e.UserId == currentUser.UserId)
            .Select(e => new { e.Id, Name = e.FirstName + " " + e.LastName }).FirstOrDefaultAsync(ct);
        if (me is null) return BadRequest(new { message = "Votre compte n'est rattaché à aucun employé." });
        if (await ProjectTaskLink.ProblemAsync(db, projectId, request.ProjectTaskId, ct) is { } wrongTask)
            return BadRequest(new { message = wrongTask });
        if (request.Note is { Length: > 2000 }) return BadRequest(new { message = "La note est trop longue." });

        var lines = 0;
        var rate = await db.TimesheetEntries.AsNoTracking()
                .Where(x => x.ProjectId == projectId && x.HourlyRate != null)
                .OrderByDescending(x => x.UpdatedAt).Select(x => x.HourlyRate).FirstOrDefaultAsync(ct)
            ?? await db.BillingSettings.AsNoTracking().Where(b => b.TenantId == tenantId)
                .Select(b => b.DefaultHourlyRate).FirstOrDefaultAsync(ct);

        // ---- Les heures ----
        if (request.HoursFromPunch)
        {
            if (await db.TimesheetEntries.AnyAsync(x => x.ProjectId == projectId && x.EmployeeId == me.Id
                    && x.PunchState != PunchState.Aucun, ct))
                return BadRequest(new { message = "Terminez d'abord votre punch." });
        }
        else
        {
            if (request.StartTime is not { } start || request.EndTime is not { } end)
                return BadRequest(new { message = "Dites à quelle heure vous avez commencé et fini." });
            // Past midnight is the next day: a night shift is still one shift.
            var endDate = end <= start ? request.Date.AddDays(1) : request.Date;
            var hours = WorkHours.Between(request.Date, start, endDate, end);
            if (hours <= 0 || hours > 24) return BadRequest(new { message = "Ces heures ne sont pas valides." });
            db.TimesheetEntries.Add(new TimesheetEntry
            {
                TenantId = tenantId,
                ProjectId = projectId,
                ProjectTaskId = request.ProjectTaskId,
                EmployeeId = me.Id,
                StartDate = request.Date,
                EndDate = endDate,
                StartTime = start,
                EndTime = end,
                Hours = hours,
                HourlyRate = await LabourRates.ClassificationRateAsync(db, tenantId, me.Id, request.Date, ct) ?? rate,
                Note = "Rapport de travail"
            });
            lines++;
        }

        // ---- Le matériel ----
        foreach (var item in request.Materials ?? [])
        {
            if (item.Quantity <= 0 || item.Quantity > 100_000) return BadRequest(new { message = "Une quantité de matériel n'est pas valide." });
            Product? product = null;
            if (item.ProductId is { } productId)
            {
                product = await db.Products.AsNoTracking().FirstOrDefaultAsync(p => p.Id == productId, ct);
                if (product is null) return BadRequest(new { message = "Un des produits n'existe plus." });
            }
            var description = product?.Title ?? item.Description?.Trim();
            if (string.IsNullOrWhiteSpace(description)) return BadRequest(new { message = "Nommez le matériel utilisé." });
            db.ProjectMaterials.Add(new ProjectMaterial
            {
                TenantId = tenantId,
                ProjectId = projectId,
                ProjectTaskId = request.ProjectTaskId,
                ProductId = product?.Id,
                Code = product?.Code,
                Description = description.Length > 500 ? description[..500] : description,
                Unit = product?.Unit,
                Quantity = item.Quantity,
                PurchasePrice = product?.PurchasePrice,
                MarginPercent = product?.MarginPercent,
                UnitPrice = product?.SellingPrice ?? 0m
            });
            lines++;
        }

        // ---- Les équipements ----
        foreach (var item in request.Equipment ?? [])
        {
            if (item.Quantity <= 0 || item.Quantity > 100_000) return BadRequest(new { message = "Une durée d'équipement n'est pas valide." });
            Domain.Equipment? equipment = null;
            if (item.EquipmentId is { } equipmentId)
            {
                equipment = await db.Equipment.AsNoTracking().FirstOrDefaultAsync(e => e.Id == equipmentId, ct);
                if (equipment is null) return BadRequest(new { message = "Un des équipements n'existe plus." });
            }
            var name = equipment?.Name ?? item.Name?.Trim();
            if (string.IsNullOrWhiteSpace(name)) return BadRequest(new { message = "Nommez l'équipement utilisé." });
            db.ProjectEquipment.Add(new ProjectEquipment
            {
                TenantId = tenantId,
                ProjectId = projectId,
                ProjectTaskId = request.ProjectTaskId,
                EquipmentId = equipment?.Id,
                Name = name.Length > 200 ? name[..200] : name,
                Unit = equipment?.Unit ?? EquipmentUnit.Heure,
                Quantity = item.Quantity,
                CostRate = equipment?.CostRate,
                SellingRate = equipment?.SellingRate,
                UsedOn = request.Date
            });
            lines++;
        }

        // ---- Les dépenses ----
        foreach (var item in request.Expenses ?? [])
        {
            if (string.IsNullOrWhiteSpace(item.Name)) return BadRequest(new { message = "Décrivez la dépense." });
            if (item.Cost <= 0 || item.Cost > 1_000_000) return BadRequest(new { message = "Le montant d'une dépense n'est pas valide." });
            if (!await db.ExpenseTypes.AnyAsync(t => t.Id == item.ExpenseTypeId, ct))
                return BadRequest(new { message = "Ce type de dépense n'existe pas." });
            db.ProjectExpenses.Add(new ProjectExpense
            {
                TenantId = tenantId,
                ProjectId = projectId,
                ProjectTaskId = request.ProjectTaskId,
                CreatedByUserId = currentUser.UserId,
                Name = item.Name.Trim().Length > 200 ? item.Name.Trim()[..200] : item.Name.Trim(),
                ExpenseTypeId = item.ExpenseTypeId,
                Cost = item.Cost,
                SpentOn = request.Date,
                IsBillable = true
            });
            lines++;
        }

        // ---- Les questions de l'entreprise ----
        var note = new StringBuilder();
        var questions = await db.AssignmentQuestions.AsNoTracking().Where(q => q.IsActive)
            .OrderBy(q => q.SortOrder).ToListAsync(ct);
        var answers = (request.Answers ?? []).ToDictionary(a => a.QuestionId, a => a.Value?.Trim());
        foreach (var question in questions)
        {
            var value = answers.GetValueOrDefault(question.Id);
            if (string.IsNullOrWhiteSpace(value))
            {
                if (question.IsRequired) return BadRequest(new { message = $"Répondez à « {question.Label} »." });
                continue;
            }
            if (value.Length > 2000) return BadRequest(new { message = $"La réponse à « {question.Label} » est trop longue." });

            decimal quantity = 0;
            switch (question.Type)
            {
                case AssignmentQuestionType.Nombre:
                    if (!decimal.TryParse(value.Replace(',', '.'), NumberStyles.Number, CultureInfo.InvariantCulture, out quantity)
                        || quantity < 0 || quantity > 100_000)
                        return BadRequest(new { message = $"La réponse à « {question.Label} » doit être un nombre." });
                    break;
                case AssignmentQuestionType.OuiNon:
                    quantity = value.Equals("oui", StringComparison.OrdinalIgnoreCase) ? 1 : 0;
                    value = quantity == 1 ? "Oui" : "Non";
                    break;
            }

            if (question.Target == AssignmentQuestionTarget.Notes || question.Type == AssignmentQuestionType.Texte)
            {
                note.AppendLine($"{question.Label} : {value}");
            }
            else if (quantity > 0)
            {
                ProjectAutomation.AddLine(db, tenantId, projectId, request.ProjectTaskId, (AutoLineSection)(question.Target - 1),
                    question.LineDescription ?? question.Label, quantity, question.UnitCost, question.UnitPrice, rate,
                    me.Id, request.Date);
                lines++;
            }
        }

        // ---- Où en est le travail ----
        var finished = false;
        string? taskTitle = null;
        if (request.ProjectTaskId is { } taskId)
        {
            var task = await db.ProjectTasks.FirstAsync(t => t.Id == taskId, ct);
            taskTitle = task.Title;
            if (request.Outcome == WorkReportOutcome.Termine)
            {
                ProjectTasksController.ApplyCompletion(task, ProjectTaskStatus.Terminee, currentUser.UserId);
                finished = true;
            }
            else if (task.Status == ProjectTaskStatus.AFaire)
            {
                ProjectTasksController.ApplyCompletion(task, ProjectTaskStatus.EnCours, currentUser.UserId);
            }
            task.UpdatedAt = DateTimeOffset.UtcNow;
        }
        else if (request.Outcome == WorkReportOutcome.Termine)
        {
            var assignment = await db.ProjectAssignments
                .FirstOrDefaultAsync(a => a.ProjectId == projectId && a.EmployeeId == me.Id, ct);
            if (assignment is not null) assignment.IsFinished = true;
            finished = true;
        }

        var header = new StringBuilder();
        header.AppendLine($"Rapport de travail — {me.Name.Trim()} — {request.Date:yyyy-MM-dd}");
        if (taskTitle is not null) header.AppendLine($"Tâche : {taskTitle}");
        header.AppendLine(request.Outcome switch
        {
            WorkReportOutcome.Termine => "Travail terminé.",
            WorkReportOutcome.JeReviens => "Travail à terminer : je vais revenir.",
            _ => "Travail à terminer : quelqu'un doit revenir."
        });
        if (!string.IsNullOrWhiteSpace(request.Note)) header.AppendLine(request.Note.Trim());
        var body = (header.ToString() + note).Trim();
        db.ProjectNotes.Add(new ProjectNote
        {
            TenantId = tenantId,
            ProjectId = projectId,
            Body = body.Length > 4000 ? body[..4000] : body,
            CreatedById = currentUser.UserId
        });

        await db.SaveChangesAsync(ct);
        await ProjectAutomation.MarkReadyToBillAsync(db, projectId, ct);
        return Ok(new WorkReportResultDto(lines, finished));
    }
}
