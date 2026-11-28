using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Personal;

public record MyAssetMaintenanceDto(string Label, int IntervalMonths, DateOnly NextDue, DateOnly? LastDoneOn);

public record MyAssetProjectDto(string Number, string? Description, ProjectStatus Status, DateTimeOffset CreatedAt);

public record MyAssetDto(
    Guid Id,
    string CompanyName,
    string Label,
    string Designation,
    string? TypeName,
    string? Make,
    string? Model,
    int? Year,
    string? SerialNumber,
    string? Reference,
    decimal? Usage,
    string? UsageUnit,
    string? Address,
    string? Notes,
    bool IsActive,
    List<MyAssetMaintenanceDto> Maintenances,
    List<MyAssetProjectDto> Projects);

/// <summary>
/// What this person owns that companies work on — their car at the garage, their house at the
/// contractor — gathered from every company that keeps it on their customer file. Reading only:
/// the record is the company's, and changing it is a conversation with them.
/// </summary>
[ApiController]
[Route("api/mon-espace/actifs")]
[Authorize]
public class MyAssetsController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<MyAssetDto>>> List(CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return Forbid();

        var mine = await PersonalDeskController.MyClientIdsAsync(db, userId, ct);
        if (mine.Count == 0) return Ok(new List<MyAssetDto>());

        var assets = await db.ClientAssets.IgnoreQueryFilters().AsNoTracking()
            .Where(a => mine.Contains(a.ClientId))
            .Include(a => a.AssetType)
            .Include(a => a.Address)
            .ToListAsync(ct);
        if (assets.Count == 0) return Ok(new List<MyAssetDto>());

        var ids = assets.Select(a => a.Id).ToList();
        var tenantIds = assets.Select(a => a.TenantId).Distinct().ToList();

        var companies = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
            .Where(t => tenantIds.Contains(t.Id))
            .ToDictionaryAsync(t => t.Id, t => t.Name, ct);

        var maintenances = (await db.AssetMaintenances.IgnoreQueryFilters().AsNoTracking()
                .Where(m => ids.Contains(m.ClientAssetId))
                .OrderBy(m => m.NextDue)
                .ToListAsync(ct))
            .ToLookup(m => m.ClientAssetId);

        // The work done on it, newest first: what a customer wants to know is when it was last in.
        var projects = (await db.Projects.IgnoreQueryFilters().AsNoTracking()
                .Where(p => p.ClientAssetId != null && ids.Contains(p.ClientAssetId.Value) && p.DeletedAt == null)
                .OrderByDescending(p => p.CreatedAt)
                .Select(p => new { AssetId = p.ClientAssetId!.Value, p.Number, p.Description, p.Status, p.CreatedAt })
                .ToListAsync(ct))
            .ToLookup(p => p.AssetId);

        var items = assets
            .OrderBy(a => !a.IsActive)
            .ThenBy(a => a.Label)
            .Select(a => new MyAssetDto(
                a.Id,
                companies.GetValueOrDefault(a.TenantId) ?? "",
                a.Label,
                a.Designation,
                a.AssetType?.Name,
                a.Make,
                a.Model,
                a.Year,
                a.SerialNumber,
                a.Reference,
                a.Usage,
                a.UsageUnit,
                a.Address is null ? null : $"{a.Address.Line1}, {a.Address.City}",
                a.Notes,
                a.IsActive,
                maintenances[a.Id].Select(m => new MyAssetMaintenanceDto(m.Label, m.IntervalMonths, m.NextDue, m.LastDoneOn)).ToList(),
                projects[a.Id].Select(p => new MyAssetProjectDto($"P-{p.Number:0000}", p.Description, p.Status, p.CreatedAt)).ToList()))
            .ToList();

        return Ok(items);
    }
}
