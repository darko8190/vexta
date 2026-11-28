using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Products;

public record WarehouseDto(
    Guid Id,
    string Name,
    string? Code,
    Guid? CompanyLocationId,
    string? Address,
    string? Notes,
    bool IsDefault,
    bool IsActive,
    int ProductCount,
    decimal Units,
    decimal StockValue);

public record SaveWarehouseRequest(
    string Name,
    string? Code,
    Guid? CompanyLocationId,
    string? Notes,
    bool IsDefault,
    bool IsActive = true);

public record WarehouseProductDto(
    Guid Id,
    int Number,
    string? Code,
    string Title,
    string? Unit,
    string? BinLocation,
    decimal QuantityOnHand,
    decimal? MinimumQuantity,
    decimal? PurchasePrice);

/// <summary>
/// The places stock is kept, and what is kept in each. The count itself stays on the product;
/// a warehouse says where to go and fetch it.
/// </summary>
[ApiController]
[Route("api/entrepots")]
[StaffOnly]
[Authorize(Roles = Roles.Staff)]
[RequireActiveSubscription]
public class WarehousesController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<WarehouseDto>>> List(CancellationToken ct) => Ok(await AllAsync(ct));

    private async Task<List<WarehouseDto>> AllAsync(CancellationToken ct)
    {
        var rows = await db.Warehouses.AsNoTracking()
            .OrderByDescending(w => w.IsDefault).ThenBy(w => w.Name)
            .Select(w => new
            {
                w.Id,
                w.Name,
                w.Code,
                w.CompanyLocationId,
                Line1 = w.CompanyLocation == null ? null : w.CompanyLocation.Line1,
                City = w.CompanyLocation == null ? null : w.CompanyLocation.City,
                w.Notes,
                w.IsDefault,
                w.IsActive
            })
            .ToListAsync(ct);

        var stock = await db.Products.AsNoTracking()
            .Where(p => p.WarehouseId != null && !p.IsParent)
            .GroupBy(p => p.WarehouseId!.Value)
            .Select(g => new
            {
                g.Key,
                Count = g.Count(),
                Units = g.Sum(p => p.TracksInventory ? p.QuantityOnHand : 0m),
                Value = g.Sum(p => p.TracksInventory ? p.QuantityOnHand * (p.PurchasePrice ?? 0m) : 0m)
            })
            .ToDictionaryAsync(x => x.Key, ct);

        return rows.Select(w =>
        {
            var s = stock.GetValueOrDefault(w.Id);
            return new WarehouseDto(
                w.Id, w.Name, w.Code, w.CompanyLocationId,
                w.Line1 is null ? null : $"{w.Line1}, {w.City}",
                w.Notes, w.IsDefault, w.IsActive,
                s?.Count ?? 0, s?.Units ?? 0m, Math.Round(s?.Value ?? 0m, 2));
        }).ToList();
    }

    [HttpGet("{id:guid}/produits")]
    public async Task<ActionResult<List<WarehouseProductDto>>> Products(Guid id, CancellationToken ct)
    {
        if (!await db.Warehouses.AnyAsync(w => w.Id == id, ct)) return NotFound();
        var items = await db.Products.AsNoTracking()
            .Where(p => p.WarehouseId == id && !p.IsParent)
            .OrderBy(p => p.BinLocation).ThenBy(p => p.Title)
            .Select(p => new WarehouseProductDto(
                p.Id, p.Number, p.Code, p.Title, p.Unit, p.BinLocation, p.QuantityOnHand, p.MinimumQuantity, p.PurchasePrice))
            .ToListAsync(ct);
        return Ok(items);
    }

    [HttpPost]
    [Authorize(Roles = Roles.Managers)]
    [RequireBusinessTenant]
    public async Task<ActionResult<WarehouseDto>> Create(SaveWarehouseRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        if (await ProblemAsync(request, null, ct) is { } problem) return BadRequest(new { message = problem });

        // The first one is where things are kept until there is a second.
        var first = !await db.Warehouses.AnyAsync(ct);
        var warehouse = new Warehouse { TenantId = tenantId, Name = request.Name.Trim() };
        Apply(warehouse, request);
        warehouse.IsDefault = request.IsDefault || first;
        if (warehouse.IsDefault) await ClearDefaultAsync(ct);

        db.Warehouses.Add(warehouse);
        await db.SaveChangesAsync(ct);
        return Ok(await OneAsync(warehouse.Id, ct));
    }

    [HttpPut("{id:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<WarehouseDto>> Update(Guid id, SaveWarehouseRequest request, CancellationToken ct)
    {
        var warehouse = await db.Warehouses.FirstOrDefaultAsync(w => w.Id == id, ct);
        if (warehouse is null) return NotFound();
        if (await ProblemAsync(request, id, ct) is { } problem) return BadRequest(new { message = problem });

        if (request.IsDefault && !warehouse.IsDefault) await ClearDefaultAsync(ct);
        Apply(warehouse, request);
        warehouse.IsDefault = request.IsDefault;
        warehouse.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(await OneAsync(id, ct));
    }

    /// <summary>Its products stay, with no warehouse: the stock is still on the shelf somewhere.</summary>
    [HttpDelete("{id:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var warehouse = await db.Warehouses.FirstOrDefaultAsync(w => w.Id == id, ct);
        if (warehouse is null) return NotFound();
        await db.Products.Where(p => p.WarehouseId == id)
            .ExecuteUpdateAsync(u => u.SetProperty(p => p.WarehouseId, (Guid?)null), ct);
        db.Warehouses.Remove(warehouse);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static void Apply(Warehouse warehouse, SaveWarehouseRequest request)
    {
        warehouse.Name = request.Name.Trim();
        warehouse.Code = string.IsNullOrWhiteSpace(request.Code) ? null : request.Code.Trim();
        warehouse.CompanyLocationId = request.CompanyLocationId;
        warehouse.Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();
        warehouse.IsActive = request.IsActive;
    }

    private async Task ClearDefaultAsync(CancellationToken ct) =>
        await db.Warehouses.Where(w => w.IsDefault)
            .ExecuteUpdateAsync(u => u.SetProperty(w => w.IsDefault, false), ct);

    private async Task<string?> ProblemAsync(SaveWarehouseRequest request, Guid? id, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Name)) return "Donnez un nom à l'entrepôt.";
        if (request.Name.Trim().Length > 100) return "Ce nom est trop long.";
        if (request.Code is { Length: > 30 }) return "Ce code est trop long.";
        if (request.Notes is { Length: > 2000 }) return "La note est trop longue.";
        var name = request.Name.Trim().ToLower();
        if (await db.Warehouses.AnyAsync(w => w.Id != id && w.Name.ToLower() == name, ct))
            return "Un entrepôt porte déjà ce nom.";
        if (request.CompanyLocationId is { } locationId && !await db.CompanyLocations.AnyAsync(l => l.Id == locationId, ct))
            return "Cette adresse n'existe plus.";
        return null;
    }

    private async Task<WarehouseDto> OneAsync(Guid id, CancellationToken ct) =>
        (await AllAsync(ct)).First(w => w.Id == id);
}
