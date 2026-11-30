using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Team;

public record TenantRoleDto(Guid Id, string Name, bool CanManage, List<string> Views, List<string> Rights, int EmployeeCount);

/// <param name="Rights">"/clients:creer" and the like. Null: every right on every view when CanManage, none otherwise.</param>
public record SaveTenantRoleRequest(string Name, bool CanManage, List<string>? Views, List<string>? Rights = null);

/// <summary>The menu of the person signed in, when their role is one the company made. Null views: the role's defaults apply.</summary>
public record MyTenantRoleDto(Guid? Id, string? Name, List<string>? Views, List<string>? Rights = null);

/// <summary>
/// The roles a company makes for itself (Paramètres › Employés et rôles). Only the owner
/// writes them: a role is a way of handing out what people can see and do, and handing that
/// out is the administrator's.
/// </summary>
[ApiController]
[Route("api/roles")]
[Authorize(Roles = Roles.Staff)]
public class TenantRolesController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    private const int MaxRoles = 30;

    [HttpGet]
    public async Task<ActionResult<List<TenantRoleDto>>> List(CancellationToken ct)
    {
        var roles = await db.TenantRoles.AsNoTracking().OrderBy(r => r.Name).ToListAsync(ct);
        var counts = await db.Employees.AsNoTracking()
            .Where(e => e.TenantRoleId != null)
            .GroupBy(e => e.TenantRoleId!.Value)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        return Ok(roles.Select(r => ToDto(r, counts.GetValueOrDefault(r.Id))).ToList());
    }

    /// <summary>What the menu of the person signed in is made of, when a company role is theirs.</summary>
    [HttpGet("moi")]
    public async Task<ActionResult<MyTenantRoleDto>> Mine(CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return Ok(new MyTenantRoleDto(null, null, null));
        var role = await db.Employees.AsNoTracking()
            .Where(e => e.UserId == userId && e.TenantRole != null)
            .Select(e => e.TenantRole!)
            .FirstOrDefaultAsync(ct);
        return Ok(role is null
            ? new MyTenantRoleDto(null, null, null)
            : new MyTenantRoleDto(role.Id, role.Name, role.Views, role.Rights));
    }

    [HttpPost]
    [Authorize(Roles = Roles.Owner)]
    public async Task<ActionResult<TenantRoleDto>> Create(SaveTenantRoleRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });
        if (await db.TenantRoles.CountAsync(ct) >= MaxRoles) return BadRequest(new { message = $"{MaxRoles} rôles au maximum." });
        if (await NameTakenAsync(request.Name, null, ct)) return BadRequest(new { message = "Un rôle porte déjà ce nom." });

        var role = new TenantRole { TenantId = tenantId, Name = request.Name.Trim() };
        Apply(role, request);
        db.TenantRoles.Add(role);
        await db.SaveChangesAsync(ct);
        return Ok(ToDto(role, 0));
    }

    [HttpPut("{id:guid}")]
    [Authorize(Roles = Roles.Owner)]
    public async Task<ActionResult<TenantRoleDto>> Update(Guid id, SaveTenantRoleRequest request, CancellationToken ct)
    {
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });
        var role = await db.TenantRoles.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (role is null) return NotFound();
        if (await NameTakenAsync(request.Name, id, ct)) return BadRequest(new { message = "Un rôle porte déjà ce nom." });

        role.Name = request.Name.Trim();
        Apply(role, request);
        role.UpdatedAt = DateTimeOffset.UtcNow;

        // Its people take the new base at once: the sign-in is signed from the membership, and a
        // right taken away has to reach it, not wait for somebody to edit each employee.
        var employees = await db.Employees.Where(e => e.TenantRoleId == id).ToListAsync(ct);
        foreach (var employee in employees)
        {
            employee.Role = role.BaseRole;
            employee.UpdatedAt = DateTimeOffset.UtcNow;
        }
        var userIds = employees.Where(e => e.UserId != null).Select(e => e.UserId!.Value).ToList();
        var memberships = await db.TenantMemberships
            .Where(m => m.TenantId == role.TenantId && userIds.Contains(m.UserId) && m.Role != UserRole.Client)
            .ToListAsync(ct);
        foreach (var membership in memberships) membership.Role = role.BaseRole;

        await db.SaveChangesAsync(ct);
        return Ok(ToDto(role, employees.Count));
    }

    /// <summary>Its people keep the base role they had, as Employé or Chargé de projet.</summary>
    [HttpDelete("{id:guid}")]
    [Authorize(Roles = Roles.Owner)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var role = await db.TenantRoles.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (role is null) return NotFound();
        foreach (var employee in await db.Employees.Where(e => e.TenantRoleId == id).ToListAsync(ct))
        {
            employee.TenantRoleId = null;
        }
        db.TenantRoles.Remove(role);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private Task<bool> NameTakenAsync(string name, Guid? except, CancellationToken ct)
    {
        var wanted = name.Trim().ToLower();
        return db.TenantRoles.AnyAsync(r => r.Id != except && r.Name.ToLower() == wanted, ct);
    }

    private static void Apply(TenantRole role, SaveTenantRoleRequest request)
    {
        role.Views = (request.Views ?? []).Select(v => v.Trim()).Where(v => v.Length > 0).Distinct().ToList();
        var rights = request.Rights
            ?? (request.CanManage ? role.Views.SelectMany(v => ViewRightsFilter.Actions.Select(a => $"{v}:{a}")).ToList() : []);
        // A right on a view the role does not show would be a door with no handle: dropped.
        role.Rights = rights
            .Select(r => r.Trim())
            .Where(r => r.Split(':') is [var view, var action] && role.Views.Contains(view) && ViewRightsFilter.Actions.Contains(action))
            .Distinct()
            .ToList();
        role.BaseRole = role.Rights.Count > 0 ? UserRole.ProjectManager : UserRole.TenantUser;
    }

    private static string? Problem(SaveTenantRoleRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name)) return "Le nom du rôle est obligatoire.";
        if (request.Name.Trim().Length > 80) return "Le nom du rôle ne peut pas dépasser 80 caractères.";
        var reserved = new[] { "administrateur", "chargé de projet", "employé" };
        if (reserved.Contains(request.Name.Trim().ToLowerInvariant())) return "Ce nom est celui d'un rôle par défaut.";
        if (request.Views is { Count: > 60 }) return "Trop de vues.";
        if (request.Views?.Any(v => !v.StartsWith('/') || v.Length > 100) == true) return "Une vue est illisible.";
        if (request.Rights is { Count: > 200 }) return "Trop de droits.";
        return null;
    }

    private static TenantRoleDto ToDto(TenantRole role, int count) =>
        new(role.Id, role.Name, role.BaseRole == UserRole.ProjectManager, role.Views, role.Rights, count);
}
