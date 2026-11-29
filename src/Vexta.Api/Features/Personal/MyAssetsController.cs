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

/// <summary>A company this person is a client of: where a new asset can be filed.</summary>
public record MyAssetCompanyDto(Guid TenantId, string CompanyName);

/// <summary>What the person types to add something they own to a company's file.</summary>
public record CreateMyAssetRequest(
    Guid TenantId, string Label, string? Make, string? Model, int? Year, string? SerialNumber, string? Notes);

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

    /// <summary>The companies whose client file a new asset can go on.</summary>
    [HttpGet("entreprises")]
    public async Task<ActionResult<List<MyAssetCompanyDto>>> Companies(CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return Forbid();
        var mine = await PersonalDeskController.MyClientIdsAsync(db, userId, ct);
        if (mine.Count == 0) return Ok(new List<MyAssetCompanyDto>());

        var rows = await db.Clients.IgnoreQueryFilters().AsNoTracking()
            .Where(c => mine.Contains(c.Id))
            .Join(db.Tenants.IgnoreQueryFilters().AsNoTracking(), c => c.TenantId, t => t.Id, (c, t) => new { t.Id, t.Name })
            .Distinct()
            .OrderBy(t => t.Name)
            .ToListAsync(ct);
        return Ok(rows.Select(r => new MyAssetCompanyDto(r.Id, r.Name)).ToList());
    }

    /// <summary>
    /// Adds something the person owns to their file at one company, so that company sees it and
    /// can work on it. The record is the company's from then on, like the ones it adds itself.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult> Create(CreateMyAssetRequest request, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return Forbid();
        var label = request.Label?.Trim();
        if (string.IsNullOrEmpty(label)) return BadRequest(new { message = "Donnez un nom à cet actif." });
        if (label.Length > 200) return BadRequest(new { message = "Le nom est trop long." });
        if (request.Year is < 1900 or > 2100) return BadRequest(new { message = "L'année n'est pas valide." });

        var mine = await PersonalDeskController.MyClientIdsAsync(db, userId, ct);
        var clientId = await db.Clients.IgnoreQueryFilters().AsNoTracking()
            .Where(c => mine.Contains(c.Id) && c.TenantId == request.TenantId)
            .Select(c => (Guid?)c.Id)
            .FirstOrDefaultAsync(ct);
        if (clientId is null) return BadRequest(new { message = "Vous n'êtes pas client de cette entreprise." });

        static string? Clean(string? value, int max) =>
            string.IsNullOrWhiteSpace(value) ? null : value.Trim() is { } v && v.Length > max ? v[..max] : value.Trim();

        db.ClientAssets.Add(new ClientAsset
        {
            TenantId = request.TenantId,
            ClientId = clientId.Value,
            Label = label,
            Make = Clean(request.Make, 100),
            Model = Clean(request.Model, 100),
            Year = request.Year,
            SerialNumber = Clean(request.SerialNumber, 100),
            Notes = Clean(request.Notes, 2000)
        });
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
