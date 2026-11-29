using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Products;

/// <summary>
/// The main photograph of each product, as a signed link: a variant without its own takes its
/// parent's. Read without the tenant filter, so a customer's own space can show the pictures of
/// what they ordered from another company. A link that cannot be signed is left out.
/// </summary>
public static class ProductImageLinks
{
    public static async Task<Dictionary<Guid, string>> ForAsync(
        VextaDbContext db, IR2StorageService storage, IEnumerable<Guid> productIds, CancellationToken ct)
    {
        var ids = productIds.Distinct().ToList();
        if (ids.Count == 0) return [];

        var parents = await db.Products.IgnoreQueryFilters().AsNoTracking()
            .Where(p => ids.Contains(p.Id))
            .Select(p => new { p.Id, p.ParentProductId })
            .ToListAsync(ct);
        var lookIn = ids.Concat(parents.Where(p => p.ParentProductId != null).Select(p => p.ParentProductId!.Value)).Distinct().ToList();

        var images = await db.ProductImages.IgnoreQueryFilters().AsNoTracking()
            .Where(i => lookIn.Contains(i.ProductId))
            .OrderByDescending(i => i.IsPrimary).ThenBy(i => i.SortOrder)
            .Select(i => new { i.ProductId, i.MediaAsset!.ObjectKey, i.MediaAsset!.FileName })
            .ToListAsync(ct);
        var first = images.GroupBy(i => i.ProductId).ToDictionary(g => g.Key, g => g.First());

        var result = new Dictionary<Guid, string>();
        foreach (var product in parents)
        {
            var image = first.GetValueOrDefault(product.Id)
                ?? (product.ParentProductId is { } parent ? first.GetValueOrDefault(parent) : null);
            if (image is null) continue;
            try { result[product.Id] = await storage.CreateDownloadUrlAsync(image.ObjectKey, image.FileName, ct); }
            catch (InvalidOperationException) { }
        }
        return result;
    }
}
