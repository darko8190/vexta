using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Clients;

/// <summary>
/// A client's products: which of the company's products this client may see and order, and at
/// what discount. The list is built from the choice (every product, some categories, or a hand
/// picked selection) and then holds one discount per product, editable line by line.
/// </summary>
[ApiController]
[Route("api/clients/{clientId:guid}/catalogue")]
[StaffOnly]
[Authorize(Roles = Roles.Staff)]
[RequireActiveSubscription]
public class ClientCatalogController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ClientCatalogDto>> Get(Guid clientId, CancellationToken ct)
    {
        if (!await db.Clients.AnyAsync(c => c.Id == clientId, ct)) return NotFound();

        var catalog = await db.ClientCatalogs.FirstOrDefaultAsync(c => c.ClientId == clientId, ct);
        if (catalog is not null)
        {
            // Products added to the company since, in a category the list covers, join it here.
            await ClientCatalogs.SyncAsync(db, catalog, ct);
        }

        return Ok(await ReadAsync(clientId, catalog, ct));
    }

    /// <summary>
    /// The choice and the default discount. A new default can be carried to the list three ways:
    /// onto every product, onto only the products that had the old default, or onto those and the
    /// others moved by the same difference — so a product given 5 points more than the old
    /// default keeps its 5 points over the new one.
    /// </summary>
    [HttpPut]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<ClientCatalogDto>> Save(Guid clientId, SaveClientCatalogRequest request, CancellationToken ct)
    {
        if (!await db.Clients.AnyAsync(c => c.Id == clientId, ct)) return NotFound();
        if (currentUser.TenantId is not { } tenantId) return Forbid();

        if (request.DefaultDiscountPercent is < -1000 or > 100)
        {
            return BadRequest(new { message = "Le rabais doit être entre -1000 % et 100 %." });
        }

        var categoryIds = (request.CategoryIds ?? []).Distinct().ToList();
        if (request.Mode == ClientCatalogMode.Categories && categoryIds.Count == 0)
        {
            return BadRequest(new { message = "Choisissez au moins une catégorie." });
        }

        var catalog = await db.ClientCatalogs.FirstOrDefaultAsync(c => c.ClientId == clientId, ct);
        var previousDefault = catalog?.DefaultDiscountPercent ?? request.DefaultDiscountPercent;

        if (catalog is null)
        {
            catalog = new ClientCatalog { TenantId = tenantId, ClientId = clientId };
            db.ClientCatalogs.Add(catalog);
        }

        catalog.IsEnabled = request.IsEnabled;
        catalog.Mode = request.Mode;
        catalog.CategoryIds = request.Mode == ClientCatalogMode.Categories ? categoryIds : [];
        catalog.DefaultDiscountPercent = request.DefaultDiscountPercent;
        catalog.UpdatedAt = DateTimeOffset.UtcNow;

        var change = request.DefaultDiscountPercent - previousDefault;
        if (change != 0 && request.Apply is { } apply)
        {
            var items = await db.ClientCatalogItems.Where(i => i.ClientId == clientId).ToListAsync(ct);
            foreach (var item in items)
            {
                var hadDefault = item.DiscountPercent == previousDefault;
                item.DiscountPercent = apply switch
                {
                    ClientCatalogApply.Tout => request.DefaultDiscountPercent,
                    ClientCatalogApply.AnciennesMarges => hadDefault ? request.DefaultDiscountPercent : item.DiscountPercent,
                    ClientCatalogApply.AnciennesMargesEtEcart => hadDefault
                        ? request.DefaultDiscountPercent
                        : Math.Min(100, item.DiscountPercent + change),
                    _ => item.DiscountPercent
                };
            }
        }

        await db.SaveChangesAsync(ct);
        await ClientCatalogs.SyncAsync(db, catalog, ct);

        return Ok(await ReadAsync(clientId, catalog, ct));
    }

    /// <summary>One product's discount, typed in the list.</summary>
    [HttpPut("produits/{productId:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<ClientCatalogItemDto>> SetDiscount(
        Guid clientId, Guid productId, SetCatalogDiscountRequest request, CancellationToken ct)
    {
        if (request.DiscountPercent is < -1000 or > 100)
        {
            return BadRequest(new { message = "Le rabais doit être entre -1000 % et 100 %." });
        }

        var item = await db.ClientCatalogItems.Include(i => i.Product).ThenInclude(p => p!.Category)
            .FirstOrDefaultAsync(i => i.ClientId == clientId && i.ProductId == productId, ct);
        if (item is null) return NotFound();

        item.DiscountPercent = request.DiscountPercent;
        await db.SaveChangesAsync(ct);
        return Ok(ToDto(item));
    }

    /// <summary>Products added by hand, for a selection.</summary>
    [HttpPost("produits")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<ClientCatalogDto>> Add(Guid clientId, AddCatalogProductsRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        var catalog = await db.ClientCatalogs.FirstOrDefaultAsync(c => c.ClientId == clientId, ct);
        if (catalog is null) return NotFound();

        var ids = (request.ProductIds ?? []).Distinct().ToList();
        // A parent is not sold itself: picking one adds its variants.
        var known = await db.Products
            .Where(p => !p.IsParent && (ids.Contains(p.Id) || (p.ParentProductId != null && ids.Contains(p.ParentProductId.Value))))
            .Select(p => p.Id).ToListAsync(ct);
        var already = await db.ClientCatalogItems.Where(i => i.ClientId == clientId && known.Contains(i.ProductId))
            .Select(i => i.ProductId).ToListAsync(ct);

        foreach (var id in known.Except(already))
        {
            db.ClientCatalogItems.Add(new ClientCatalogItem
            {
                TenantId = tenantId,
                ClientId = clientId,
                ProductId = id,
                DiscountPercent = catalog.DefaultDiscountPercent
            });
        }

        await db.SaveChangesAsync(ct);
        return Ok(await ReadAsync(clientId, catalog, ct));
    }

    [HttpDelete("produits/{productId:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<IActionResult> Remove(Guid clientId, Guid productId, CancellationToken ct)
    {
        var item = await db.ClientCatalogItems.FirstOrDefaultAsync(i => i.ClientId == clientId && i.ProductId == productId, ct);
        if (item is null) return NotFound();
        db.ClientCatalogItems.Remove(item);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private async Task<ClientCatalogDto> ReadAsync(Guid clientId, ClientCatalog? catalog, CancellationToken ct)
    {
        var items = await db.ClientCatalogItems.AsNoTracking()
            .Where(i => i.ClientId == clientId)
            .Include(i => i.Product).ThenInclude(p => p!.Category)
            .OrderBy(i => i.Product!.Title)
            .ToListAsync(ct);

        return new ClientCatalogDto(
            catalog is not null,
            catalog?.IsEnabled ?? false,
            catalog?.Mode ?? ClientCatalogMode.Tous,
            catalog?.CategoryIds ?? [],
            catalog?.DefaultDiscountPercent ?? 0,
            items.Select(ToDto).ToList());
    }

    private static ClientCatalogItemDto ToDto(ClientCatalogItem item) => new(
        item.ProductId,
        item.Product!.Number,
        item.Product.Code,
        item.Product.Title,
        item.Product.Category?.Name,
        item.Product.Unit,
        item.Product.SellingPrice,
        item.DiscountPercent,
        ClientCatalogItem.PriceFor(item.Product.SellingPrice, item.DiscountPercent));
}

/// <summary>How a new default discount is carried to the products already on the list.</summary>
public enum ClientCatalogApply
{
    /// <summary>Every product takes the new default.</summary>
    Tout = 0,
    /// <summary>Only the products that had the old default; the others keep theirs.</summary>
    AnciennesMarges = 1,
    /// <summary>The products at the old default take the new one; the others move by the same difference.</summary>
    AnciennesMargesEtEcart = 2
}

public record SaveClientCatalogRequest(
    bool IsEnabled,
    ClientCatalogMode Mode,
    List<Guid>? CategoryIds,
    decimal DefaultDiscountPercent,
    ClientCatalogApply? Apply);

public record SetCatalogDiscountRequest(decimal DiscountPercent);

public record AddCatalogProductsRequest(List<Guid>? ProductIds);

public record ClientCatalogDto(
    bool Exists,
    bool IsEnabled,
    ClientCatalogMode Mode,
    List<Guid> CategoryIds,
    decimal DefaultDiscountPercent,
    List<ClientCatalogItemDto> Items);

public record ClientCatalogItemDto(
    Guid ProductId,
    int Number,
    string? Code,
    string Title,
    string? CategoryName,
    string? Unit,
    decimal? SellingPrice,
    decimal DiscountPercent,
    decimal? ClientPrice);

/// <summary>
/// The list kept in step with its choice, and the prices a client pays — shared by the
/// company's screen, the client's personal space, the client company's Fournisseurs and the
/// shop's checkout, so all four agree on one figure.
/// </summary>
public static class ClientCatalogs
{
    /// <summary>
    /// Adds the products the choice now covers and drops the ones it no longer does. A selection
    /// is never touched: it is exactly what was picked.
    /// </summary>
    public static async Task SyncAsync(VextaDbContext db, ClientCatalog catalog, CancellationToken ct)
    {
        if (catalog.Mode == ClientCatalogMode.Selection) return;

        var products = db.Products.IgnoreQueryFilters()
            .Where(p => p.TenantId == catalog.TenantId && p.DeletedAt == null && !p.IsParent);
        if (catalog.Mode == ClientCatalogMode.Categories)
        {
            var categories = catalog.CategoryIds;
            // A variant belongs to its parent's category when it has none of its own: variants
            // made before they copied their parent carry no category at all.
            products = products.Where(p =>
                (p.CategoryId != null && categories.Contains(p.CategoryId.Value))
                || (p.CategoryId == null && p.ParentProduct != null && p.ParentProduct.CategoryId != null
                    && categories.Contains(p.ParentProduct.CategoryId.Value)));
        }

        var wanted = await products.Select(p => p.Id).ToListAsync(ct);
        var items = await db.ClientCatalogItems.IgnoreQueryFilters()
            .Where(i => i.ClientId == catalog.ClientId && i.TenantId == catalog.TenantId)
            .ToListAsync(ct);

        var have = items.Select(i => i.ProductId).ToHashSet();
        var wantedSet = wanted.ToHashSet();
        var changed = false;

        foreach (var id in wanted.Where(id => !have.Contains(id)))
        {
            db.ClientCatalogItems.Add(new ClientCatalogItem
            {
                TenantId = catalog.TenantId,
                ClientId = catalog.ClientId,
                ProductId = id,
                DiscountPercent = catalog.DefaultDiscountPercent
            });
            changed = true;
        }

        foreach (var item in items.Where(i => !wantedSet.Contains(i.ProductId)))
        {
            db.ClientCatalogItems.Remove(item);
            changed = true;
        }

        if (changed) await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// The first of these client files that has an enabled catalogue at this company, with it.
    /// Read across tenants: the reader is the client, not the company.
    /// </summary>
    public static async Task<ClientCatalog?> EnabledForAsync(
        VextaDbContext db, Guid tenantId, IReadOnlyCollection<Guid> clientIds, CancellationToken ct)
    {
        if (clientIds.Count == 0) return null;
        return await db.ClientCatalogs.IgnoreQueryFilters()
            .Where(c => c.TenantId == tenantId && c.IsEnabled && clientIds.Contains(c.ClientId))
            .OrderBy(c => c.UpdatedAt)
            .FirstOrDefaultAsync(ct);
    }

    /// <summary>The catalogue's products with this client's prices.</summary>
    public static async Task<List<ClientPriceDto>> PricesAsync(VextaDbContext db, ClientCatalog catalog, CancellationToken ct)
    {
        await SyncAsync(db, catalog, ct);

        var rows = await db.ClientCatalogItems.IgnoreQueryFilters().AsNoTracking()
            .Where(i => i.ClientId == catalog.ClientId && i.TenantId == catalog.TenantId
                && i.Product!.DeletedAt == null)
            .OrderBy(i => i.Product!.Title)
            .Select(i => new
            {
                i.ProductId,
                i.Product!.Number,
                i.Product.Code,
                i.Product.Title,
                ParentTitle = i.Product.ParentProduct == null ? null : i.Product.ParentProduct.Title,
                CategoryName = i.Product.Category == null ? null : i.Product.Category.Name,
                i.Product.Unit,
                i.Product.Description,
                i.Product.SellingPrice,
                i.DiscountPercent
            })
            .ToListAsync(ct);

        return rows.Select(r => new ClientPriceDto(
                r.ProductId,
                r.Number,
                r.Code,
                r.ParentTitle is null || r.Title.StartsWith(r.ParentTitle, StringComparison.OrdinalIgnoreCase)
                    ? r.Title
                    : $"{r.ParentTitle} — {r.Title}",
                r.CategoryName,
                r.Unit,
                r.Description,
                r.SellingPrice,
                r.DiscountPercent,
                ClientCatalogItem.PriceFor(r.SellingPrice, r.DiscountPercent)))
            .ToList();
    }
}

/// <summary>A product as a client sees it on their catalogue: the list price and theirs.</summary>
public record ClientPriceDto(
    Guid ProductId,
    int Number,
    string? Code,
    string Title,
    string? CategoryName,
    string? Unit,
    string? Description,
    decimal? ListPrice,
    decimal DiscountPercent,
    decimal? Price);
