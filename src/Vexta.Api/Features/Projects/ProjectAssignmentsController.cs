using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Projects;

public record AssignedTaskDto(Guid Id, string Title, ProjectTaskStatus Status, string? ViaTeam);

/// <summary>
/// One person on the job: put on it directly (<paramref name="AssignmentId"/> set), through
/// one of its tasks, or both — with the hours they have in on it.
/// </summary>
public record ProjectAssigneeDto(
    Guid EmployeeId,
    string Name,
    string? JobTitle,
    Guid? AssignmentId,
    string? Role,
    bool IsFinished,
    List<AssignedTaskDto> Tasks,
    decimal Hours);

public record SaveProjectAssignmentRequest(Guid EmployeeId, string? Role, bool IsFinished = false);

/// <summary>
/// Who is on a project: everybody handed one of its tasks, by name or through a crew, and the
/// people put on the job itself without a task. Read by staff, changed by managers.
/// </summary>
[ApiController]
[Route("api/projects/{projectId:guid}/assignations")]
[StaffOnly]
[Authorize(Roles = Roles.Staff)]
[RequireActiveSubscription]
public class ProjectAssignmentsController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<ProjectAssigneeDto>>> List(Guid projectId, CancellationToken ct)
    {
        if (!await db.Projects.AnyAsync(p => p.Id == projectId, ct)) return NotFound();
        return Ok(await BuildAsync(db, projectId, ct));
    }

    internal static async Task<List<ProjectAssigneeDto>> BuildAsync(VextaDbContext db, Guid projectId, CancellationToken ct)
    {
        var direct = await db.ProjectAssignments.AsNoTracking()
            .Where(a => a.ProjectId == projectId)
            .Select(a => new { a.Id, a.EmployeeId, a.Role, a.IsFinished })
            .ToListAsync(ct);

        var tasks = await db.ProjectTasks.AsNoTracking()
            .Where(t => t.ProjectId == projectId)
            .Select(t => new
            {
                t.Id,
                t.Title,
                t.Status,
                Named = t.Assignees.Select(a => a.Id).ToList(),
                Team = t.AssignedTeam == null ? null : t.AssignedTeam.Name,
                Crew = t.AssignedTeam == null ? new List<Guid>() : t.AssignedTeam.Members.Select(m => m.Id).ToList()
            })
            .ToListAsync(ct);

        var byEmployee = new Dictionary<Guid, List<AssignedTaskDto>>();
        foreach (var task in tasks)
        {
            foreach (var id in task.Named)
                Add(id, new AssignedTaskDto(task.Id, task.Title, task.Status, null));
            foreach (var id in task.Crew.Where(id => !task.Named.Contains(id)))
                Add(id, new AssignedTaskDto(task.Id, task.Title, task.Status, task.Team));
        }

        void Add(Guid employeeId, AssignedTaskDto task)
        {
            if (!byEmployee.TryGetValue(employeeId, out var list)) byEmployee[employeeId] = list = [];
            list.Add(task);
        }

        var ids = byEmployee.Keys.Concat(direct.Select(d => d.EmployeeId)).Distinct().ToList();
        if (ids.Count == 0) return [];

        var people = await db.Employees.AsNoTracking()
            .Where(e => ids.Contains(e.Id))
            .Select(e => new { e.Id, Name = e.FirstName + " " + e.LastName, e.JobTitle })
            .ToDictionaryAsync(e => e.Id, ct);

        var hours = await db.TimesheetEntries.AsNoTracking()
            .Where(x => x.ProjectId == projectId && x.EmployeeId != null && ids.Contains(x.EmployeeId!.Value))
            .GroupBy(x => x.EmployeeId!.Value)
            .Select(g => new { g.Key, Hours = g.Sum(x => x.Hours) })
            .ToDictionaryAsync(x => x.Key, x => x.Hours, ct);

        return ids
            .Where(people.ContainsKey)
            .Select(id =>
            {
                var assignment = direct.FirstOrDefault(d => d.EmployeeId == id);
                return new ProjectAssigneeDto(
                    id,
                    people[id].Name,
                    people[id].JobTitle,
                    assignment?.Id,
                    assignment?.Role,
                    assignment?.IsFinished ?? false,
                    byEmployee.GetValueOrDefault(id) ?? [],
                    hours.GetValueOrDefault(id));
            })
            .OrderBy(a => a.IsFinished)
            .ThenBy(a => a.Name)
            .ToList();
    }

    [HttpPost]
    [Authorize(Roles = Roles.Managers)]
    [RequireBusinessTenant]
    public async Task<ActionResult<List<ProjectAssigneeDto>>> Create(Guid projectId, SaveProjectAssignmentRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        if (!await db.Projects.AnyAsync(p => p.Id == projectId, ct)) return NotFound();
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });
        if (!await db.Employees.AnyAsync(e => e.Id == request.EmployeeId, ct))
            return BadRequest(new { message = "Cet employé n'existe pas." });
        if (await db.ProjectAssignments.AnyAsync(a => a.ProjectId == projectId && a.EmployeeId == request.EmployeeId, ct))
            return BadRequest(new { message = "Cet employé est déjà assigné au projet." });

        db.ProjectAssignments.Add(new ProjectAssignment
        {
            TenantId = tenantId,
            ProjectId = projectId,
            EmployeeId = request.EmployeeId,
            Role = Clean(request.Role),
            IsFinished = request.IsFinished
        });

        await db.SaveChangesAsync(ct);
        return Ok(await BuildAsync(db, projectId, ct));
    }

    [HttpPut("{id:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<List<ProjectAssigneeDto>>> Update(Guid projectId, Guid id, SaveProjectAssignmentRequest request, CancellationToken ct)
    {
        var assignment = await db.ProjectAssignments.FirstOrDefaultAsync(a => a.Id == id && a.ProjectId == projectId, ct);
        if (assignment is null) return NotFound();
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });
        assignment.Role = Clean(request.Role);
        assignment.IsFinished = request.IsFinished;
        await db.SaveChangesAsync(ct);
        return Ok(await BuildAsync(db, projectId, ct));
    }

    /// <summary>The employee ends their own assignment on the job, once they have hours on it.</summary>
    [HttpPost("{id:guid}/terminer")]
    public async Task<ActionResult<List<ProjectAssigneeDto>>> Finish(Guid projectId, Guid id, CancellationToken ct)
    {
        var assignment = await db.ProjectAssignments.FirstOrDefaultAsync(a => a.Id == id && a.ProjectId == projectId, ct);
        if (assignment is null) return NotFound();
        if (currentUser.Role == UserRole.TenantUser)
        {
            var me = await db.Employees.AsNoTracking().Where(e => e.UserId == currentUser.UserId)
                .Select(e => (Guid?)e.Id).FirstOrDefaultAsync(ct);
            if (me != assignment.EmployeeId) return NotFound();
            if (!await db.TimesheetEntries.AnyAsync(x => x.ProjectId == projectId && x.EmployeeId == me && x.PunchState == PunchState.Aucun, ct))
                return BadRequest(new { message = "Entrez au moins une feuille de temps avant de terminer l'assignation." });
        }
        assignment.IsFinished = true;
        await db.SaveChangesAsync(ct);
        return Ok(await BuildAsync(db, projectId, ct));
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<IActionResult> Delete(Guid projectId, Guid id, CancellationToken ct)
    {
        var assignment = await db.ProjectAssignments.FirstOrDefaultAsync(a => a.Id == id && a.ProjectId == projectId, ct);
        if (assignment is null) return NotFound();
        db.ProjectAssignments.Remove(assignment);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static string? Problem(SaveProjectAssignmentRequest request) =>
        request.Role is { Length: > 100 } ? "Ce rôle est trop long." : null;

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
