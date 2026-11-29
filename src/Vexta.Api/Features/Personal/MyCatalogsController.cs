using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Features.Clients;
using Vexta.Api.Features.Orders;

namespace Vexta.Api.Features.Personal;

/// <summary>
/// The catalogues companies opened to this person, with their own prices — and whether each
/// company takes orders, so the page can offer the basket or simply say what things cost.
/// </summary>
[ApiController]
[Route("api/mon-espace/catalogues")]
[Authorize]
public class MyCatalogsController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<MyCatalogSummaryDto>>> List(CancellationToken ct)
    {
        if (await PersonalViewer.UserIdAsync(db, currentUser, ct) is not { } userId) return Forbid();

        var clientIds = await PersonalDeskController.MyClientIdsAsync(db, userId, ct);
        if (clientIds.Count == 0) return Ok(new List<MyCatalogSummaryDto>());

        var catalogs = await db.ClientCatalogs.IgnoreQueryFilters().AsNoTracking()
            .Where(c => c.IsEnabled && clientIds.Contains(c.ClientId))
            .Select(c => new { c.TenantId, c.ClientId })
            .ToListAsync(ct);

        var result = new List<MyCatalogSummaryDto>();
        foreach (var group in catalogs.GroupBy(c => c.TenantId))
        {
            var tenant = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
                .Where(t => t.Id == group.Key)
                .Select(t => new { t.Name, t.Slug })
                .FirstOrDefaultAsync(ct);
            if (tenant is null) continue;

            var count = await db.ClientCatalogItems.IgnoreQueryFilters()
                .CountAsync(i => i.TenantId == group.Key && i.ClientId == group.First().ClientId, ct);
            var canOrder = await ShopGate.ResolveAsync(db, tenant.Slug, ct, forCatalog: true) is not null;

            result.Add(new MyCatalogSummaryDto(group.Key, tenant.Name, tenant.Slug, canOrder, count));
        }

        return Ok(result.OrderBy(r => r.CompanyName).ToList());
    }

    [HttpGet("{tenantId:guid}")]
    public async Task<ActionResult<MyCatalogDto>> Get(Guid tenantId, CancellationToken ct)
    {
        if (await PersonalViewer.UserIdAsync(db, currentUser, ct) is not { } userId) return Forbid();

        var clientIds = await PersonalDeskController.MyClientIdsAsync(db, userId, ct);
        var catalog = await ClientCatalogs.EnabledForAsync(db, tenantId, clientIds, ct);
        if (catalog is null) return NotFound();

        var tenant = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
            .Where(t => t.Id == tenantId)
            .Select(t => new { t.Name, t.Slug })
            .FirstOrDefaultAsync(ct);
        if (tenant is null) return NotFound();

        var canOrder = await ShopGate.ResolveAsync(db, tenant.Slug, ct, forCatalog: true) is not null;
        var items = await ClientCatalogs.PricesAsync(db, catalog, ct);

        var page = await db.PublicPages.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(p => p.TenantId == tenantId, ct);
        var fulfillments = page is null ? [OrderFulfillment.Ramassage] : OrderFulfillments.Of(page);

        return Ok(new MyCatalogDto(tenantId, tenant.Name, tenant.Slug, canOrder, items, fulfillments));
    }
}

public record MyCatalogSummaryDto(Guid TenantId, string CompanyName, string Slug, bool CanOrder, int ProductCount);

public record MyCatalogDto(Guid TenantId, string CompanyName, string Slug, bool CanOrder, List<ClientPriceDto> Items,
    List<OrderFulfillment>? Fulfillments = null);
