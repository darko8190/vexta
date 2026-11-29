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
    /// <summary>Every company that keeps it, joined: « Novatek, Garage Tremblay ».</summary>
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

/// <summary>One answer to a question its type asks beyond the common fields: « Logements : 6 ».</summary>
public record MyAssetDetail(string Label, string? Value);

/// <summary>
/// What the person types to add something they own. No company: it goes on their file at every
/// company they are a client of.
/// </summary>
/// <param name="TypeName">The kind, from the list the web app offers: « Voiture », « Maison »…</param>
/// <param name="Reference">A plate, a lot number: the type says which.</param>
/// <param name="Usage">Kilometres or hours, in <paramref name="UsageUnit"/>.</param>
/// <param name="Details">What only this type asks, kept in the notes the companies read.</param>
public record CreateMyAssetRequest(
    string Label, string? Make, string? Model, int? Year, string? SerialNumber, string? Notes,
    string? TypeName = null, string? Reference = null, decimal? Usage = null, string? UsageUnit = null,
    IReadOnlyList<MyAssetDetail>? Details = null);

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
        if (await PersonalViewer.UserIdAsync(db, currentUser, ct) is not { } userId) return Forbid();

        var mine = await PersonalDeskController.MyClientIdsAsync(db, userId, ct);
        if (mine.Count == 0) return Ok(new List<MyAssetDto>());

        // What the person added reaches the companies they became a client of since.
        await SpreadAsync(mine, ct);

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

        // One entry per thing: the copies the person's own additions left at each company are
        // shown once, with every company that keeps it and all the work they did on it.
        var items = assets
            .GroupBy(a => a.OwnerKey ?? a.Id)
            .Select(group =>
            {
                var a = group.OrderBy(x => x.CreatedAt).First();
                var groupIds = group.Select(x => x.Id).ToHashSet();
                return new MyAssetDto(
                    a.Id,
                    string.Join(", ", group.Select(x => companies.GetValueOrDefault(x.TenantId) ?? "").Where(n => n.Length > 0).Distinct()),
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
                    group.Any(x => x.IsActive),
                    groupIds.SelectMany(id => maintenances[id])
                        .OrderBy(m => m.NextDue)
                        .Select(m => new MyAssetMaintenanceDto(m.Label, m.IntervalMonths, m.NextDue, m.LastDoneOn)).ToList(),
                    groupIds.SelectMany(id => projects[id])
                        .OrderByDescending(p => p.CreatedAt)
                        .Select(p => new MyAssetProjectDto($"P-{p.Number:0000}", p.Description, p.Status, p.CreatedAt)).ToList());
            })
            .OrderBy(a => !a.IsActive)
            .ThenBy(a => a.Label)
            .ToList();

        return Ok(items);
    }

    /// <summary>The companies whose client file a new asset can go on.</summary>
    [HttpGet("entreprises")]
    public async Task<ActionResult<List<MyAssetCompanyDto>>> Companies(CancellationToken ct)
    {
        if (await PersonalViewer.UserIdAsync(db, currentUser, ct) is not { } userId) return Forbid();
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
        if (PersonalViewer.IsReadOnly(currentUser)) return StatusCode(StatusCodes.Status403Forbidden, new { message = PersonalViewer.ReadOnlyMessage });
        if (currentUser.UserId is not { } userId) return Forbid();
        var label = request.Label?.Trim();
        if (string.IsNullOrEmpty(label)) return BadRequest(new { message = "Donnez un nom à cet actif." });
        if (label.Length > 200) return BadRequest(new { message = "Le nom est trop long." });
        if (request.Year is < 1900 or > 2100) return BadRequest(new { message = "L'année n'est pas valide." });

        var mine = await PersonalDeskController.MyClientIdsAsync(db, userId, ct);
        var clients = await db.Clients.IgnoreQueryFilters().AsNoTracking()
            .Where(c => mine.Contains(c.Id) && c.DeletedAt == null)
            .Select(c => new { c.Id, c.TenantId })
            .ToListAsync(ct);
        if (clients.Count == 0)
        {
            return BadRequest(new { message = "Vous n'êtes encore client d'aucune entreprise : votre actif s'ajoutera à votre dossier quand une entreprise vous ouvrira un compte client." });
        }

        static string? Clean(string? value, int max) =>
            string.IsNullOrWhiteSpace(value) ? null : value.Trim() is { } v && v.Length > max ? v[..max] : value.Trim();

        // The type's own questions go in the notes, where every company reads them.
        var details = (request.Details ?? [])
            .Where(d => !string.IsNullOrWhiteSpace(d.Label) && !string.IsNullOrWhiteSpace(d.Value))
            .Select(d => $"{d.Label.Trim()} : {d.Value!.Trim()}")
            .ToList();
        var notes = string.Join("\n", details.Concat(string.IsNullOrWhiteSpace(request.Notes) ? [] : [request.Notes.Trim()]));

        var template = new ClientAsset
        {
            Label = label,
            Make = Clean(request.Make, 100),
            Model = Clean(request.Model, 100),
            Year = request.Year,
            SerialNumber = Clean(request.SerialNumber, 100),
            Reference = Clean(request.Reference, 100),
            Usage = request.Usage is >= 0 ? request.Usage : null,
            UsageUnit = Clean(request.UsageUnit, 20),
            Notes = Clean(notes, 2000),
            OwnerKey = Guid.NewGuid()
        };
        var typeName = Clean(request.TypeName, 100);

        foreach (var client in clients.DistinctBy(c => c.TenantId))
        {
            db.ClientAssets.Add(await CopyAsync(template, typeName, client.TenantId, client.Id, ct));
        }

        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>The company's copy, with its own type of the same name, made when missing.</summary>
    private async Task<ClientAsset> CopyAsync(ClientAsset source, string? typeName, Guid tenantId, Guid clientId, CancellationToken ct)
    {
        Guid? typeId = null;
        if (typeName is not null)
        {
            var lower = typeName.ToLower();
            typeId = await db.ClientAssetTypes.IgnoreQueryFilters()
                .Where(t => t.TenantId == tenantId && t.Name.ToLower() == lower)
                .Select(t => (Guid?)t.Id)
                .FirstOrDefaultAsync(ct);
            typeId ??= db.ChangeTracker.Entries<ClientAssetType>()
                .Select(e => e.Entity)
                .FirstOrDefault(t => t.TenantId == tenantId && t.Name.ToLower() == lower)?.Id;
            if (typeId is null)
            {
                var type = new ClientAssetType { TenantId = tenantId, Name = typeName };
                db.ClientAssetTypes.Add(type);
                typeId = type.Id;
            }
        }

        return new ClientAsset
        {
            TenantId = tenantId,
            ClientId = clientId,
            AssetTypeId = typeId,
            Label = source.Label,
            Make = source.Make,
            Model = source.Model,
            Year = source.Year,
            SerialNumber = source.SerialNumber,
            Reference = source.Reference,
            Usage = source.Usage,
            UsageUnit = source.UsageUnit,
            Notes = source.Notes,
            OwnerKey = source.OwnerKey
        };
    }

    /// <summary>
    /// Gives every company the person is a client of a copy of what they added themselves, for
    /// the companies that came after the asset did.
    /// </summary>
    private async Task SpreadAsync(HashSet<Guid> mine, CancellationToken ct)
    {
        var owned = await db.ClientAssets.IgnoreQueryFilters().AsNoTracking()
            .Where(a => mine.Contains(a.ClientId) && a.OwnerKey != null)
            .Include(a => a.AssetType)
            .ToListAsync(ct);
        if (owned.Count == 0) return;

        var clients = await db.Clients.IgnoreQueryFilters().AsNoTracking()
            .Where(c => mine.Contains(c.Id) && c.DeletedAt == null)
            .Select(c => new { c.Id, c.TenantId })
            .ToListAsync(ct);

        var added = false;
        foreach (var group in owned.GroupBy(a => a.OwnerKey!.Value))
        {
            var source = group.OrderBy(a => a.CreatedAt).First();
            var has = group.Select(a => a.TenantId).ToHashSet();
            foreach (var client in clients.DistinctBy(c => c.TenantId).Where(c => !has.Contains(c.TenantId)))
            {
                db.ClientAssets.Add(await CopyAsync(source, source.AssetType?.Name, client.TenantId, client.Id, ct));
                added = true;
            }
        }
        if (added) await db.SaveChangesAsync(ct);
    }
}
