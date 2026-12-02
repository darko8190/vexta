using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Public;

/// <summary>One review as a visitor reads it. The author is a first name and an initial.</summary>
public record PublicReviewDto(
    Guid Id,
    string AuthorName,
    int Rating,
    string? Title,
    string? Body,
    DateTimeOffset CreatedAt,
    bool Edited,
    /// <summary>The author received this product in an order from this company.</summary>
    bool VerifiedPurchase,
    List<PublicReviewImageDto> Images);

public record PublicReviewImageDto(Guid Id, string Url);

/// <summary>Every review of a product, with the figures over them.</summary>
public record PublicReviewsDto(
    double Average,
    int Count,
    /// <summary>How many gave one star, two, … five: index 0 is one star.</summary>
    int[] Distribution,
    List<PublicReviewDto> Items);

/// <summary>The signed-in person's own review, to edit, and whether they may write one.</summary>
public record MyReviewDto(bool CanReview, string? Reason, PublicReviewDto? Review);

/// <summary>
/// Which product a review is about, read once for both doors: the public page that lists
/// reviews and the signed-in one that writes them. A product can be reviewed only where it can be
/// seen: a live company, its page published with its products, the product public and not a
/// variant shown on its parent's card.
/// </summary>
public static class ReviewGate
{
    public static async Task<(Guid TenantId, Guid ProductId)?> ResolveAsync(
        VextaDbContext db, string? slug, Guid productId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(slug)) return null;

        var tenant = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
            .Where(t => t.Slug == slug)
            .Select(t => new { t.Id, t.SubscriptionStatus, t.TrialEndsAt })
            .FirstOrDefaultAsync(ct);
        if (tenant is null || !TenantLive.IsLive(tenant.SubscriptionStatus, tenant.TrialEndsAt)) return null;

        var shown = await db.PublicPages.IgnoreQueryFilters().AsNoTracking()
            .AnyAsync(p => p.TenantId == tenant.Id && p.IsPublished && p.ShowProducts, ct);
        if (!shown) return null;

        var product = await db.Products.IgnoreQueryFilters().AsNoTracking()
            .Where(p => p.Id == productId && p.TenantId == tenant.Id && p.IsPublic)
            .Select(p => new { p.Id, p.ParentProductId, ParentPublic = p.ParentProduct != null && p.ParentProduct.IsPublic })
            .FirstOrDefaultAsync(ct);
        if (product is null) return null;

        // A variant shown on its parent's card is reviewed on the parent.
        return (tenant.Id, product.ParentProductId is { } parent && product.ParentPublic ? parent : product.Id);
    }

    /// <summary>« Jean C. »: enough to be a person, not enough to be found.</summary>
    public static string AuthorName(string? first, string? last)
    {
        var name = (first ?? "").Trim();
        var initial = string.IsNullOrWhiteSpace(last) ? "" : $" {char.ToUpperInvariant(last.Trim()[0])}.";
        return name.Length == 0 ? "Client" : name + initial;
    }

    public static async Task<List<PublicReviewDto>> ReadAsync(
        VextaDbContext db, IR2StorageService storage, Guid tenantId, Guid productId, Guid? onlyUserId, CancellationToken ct)
    {
        var rows = await db.ProductReviews.IgnoreQueryFilters().AsNoTracking()
            .Where(r => r.TenantId == tenantId && r.ProductId == productId && (onlyUserId == null || r.UserId == onlyUserId))
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new
            {
                r.Id,
                r.UserId,
                r.User!.FirstName,
                r.User!.LastName,
                r.Rating,
                r.Title,
                r.Body,
                r.CreatedAt,
                r.UpdatedAt,
                Images = r.Images.OrderBy(i => i.SortOrder).Select(i => new { i.Id, i.ObjectKey, i.FileName }).ToList(),
            })
            .Take(200)
            .ToListAsync(ct);

        // The product and its variants: an order names the variant that went in the basket.
        var productIds = await db.Products.IgnoreQueryFilters().AsNoTracking()
            .Where(p => p.TenantId == tenantId && (p.Id == productId || p.ParentProductId == productId))
            .Select(p => (Guid?)p.Id)
            .ToListAsync(ct);
        var authors = rows.Select(r => r.UserId).Distinct().ToList();
        var buyers = await db.CustomerOrderLines.IgnoreQueryFilters().AsNoTracking()
            .Where(l => l.TenantId == tenantId && productIds.Contains(l.ProductId)
                && l.Order!.Status == CustomerOrderStatus.Livree && authors.Contains(l.Order.PlacedByUserId))
            .Select(l => l.Order!.PlacedByUserId)
            .Distinct()
            .ToListAsync(ct);

        var result = new List<PublicReviewDto>(rows.Count);
        foreach (var row in rows)
        {
            var images = new List<PublicReviewImageDto>(row.Images.Count);
            foreach (var image in row.Images)
            {
                try
                {
                    images.Add(new PublicReviewImageDto(image.Id, await storage.CreateDownloadUrlAsync(image.ObjectKey, image.FileName, ct)));
                }
                catch (InvalidOperationException)
                {
                    // Storage unreachable: the review stays, without its photograph.
                }
            }

            result.Add(new PublicReviewDto(
                row.Id, AuthorName(row.FirstName, row.LastName), row.Rating, row.Title, row.Body, row.CreatedAt,
                row.UpdatedAt - row.CreatedAt > TimeSpan.FromMinutes(1), buyers.Contains(row.UserId), images));
        }

        return result;
    }
}

/// <summary>Reading a product's reviews, for anybody.</summary>
[ApiController]
[Route("api/public/companies")]
[AllowAnonymous]
public class PublicReviewsController(VextaDbContext db, IR2StorageService storage) : ControllerBase
{
    [HttpGet("{slug}/produits/{productId:guid}/avis")]
    public async Task<ActionResult<PublicReviewsDto>> List(string slug, Guid productId, CancellationToken ct)
    {
        if (await ReviewGate.ResolveAsync(db, slug, productId, ct) is not { } target) return NotFound();

        var items = await ReviewGate.ReadAsync(db, storage, target.TenantId, target.ProductId, null, ct);
        var distribution = new int[5];
        foreach (var item in items) distribution[Math.Clamp(item.Rating, 1, 5) - 1]++;
        var average = items.Count == 0 ? 0 : Math.Round(items.Average(i => i.Rating), 1);

        return Ok(new PublicReviewsDto(average, items.Count, distribution, items));
    }
}

/// <summary>
/// Writing a review: signed in, once per product, never about one's own company.
///
/// Its own controller for the reason <see cref="Orders.ShopOrdersController"/> is: an anonymous
/// class would silently open an authenticated action.
/// </summary>
[ApiController]
[Route("api/boutique/avis")]
[Authorize]
public class ProductReviewsController(
    VextaDbContext db, IR2StorageService storage, ICurrentUserService currentUser) : ControllerBase
{
    private const int MaxPhotos = 5;
    private const long MaxPhotoBytes = 10L * 1024 * 1024;

    [HttpGet("mien")]
    public async Task<ActionResult<MyReviewDto>> Mine([FromQuery] string slug, [FromQuery] Guid productId, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return Forbid();
        if (await ReviewGate.ResolveAsync(db, slug, productId, ct) is not { } target) return NotFound();

        if (await IsMemberAsync(target.TenantId, userId, ct))
            return Ok(new MyReviewDto(false, "Vous faites partie de cette entreprise : vous ne pouvez pas évaluer ses produits.", null));

        var mine = await ReviewGate.ReadAsync(db, storage, target.TenantId, target.ProductId, userId, ct);
        return Ok(new MyReviewDto(true, null, mine.FirstOrDefault()));
    }

    /// <summary>Writes or rewrites the caller's review. Multipart, for the photographs.</summary>
    [HttpPost]
    [RequestSizeLimit(60 * 1024 * 1024)]
    public async Task<ActionResult<PublicReviewDto>> Save(
        [FromForm] string slug,
        [FromForm] Guid productId,
        [FromForm] int rating,
        [FromForm] string? title,
        [FromForm] string? body,
        [FromForm] List<Guid>? keepImageIds,
        [FromForm] List<IFormFile>? photos,
        CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return Forbid();
        if (await ReviewGate.ResolveAsync(db, slug, productId, ct) is not { } target) return NotFound();
        if (await IsMemberAsync(target.TenantId, userId, ct))
            return BadRequest(new { message = "Vous ne pouvez pas évaluer les produits de votre propre entreprise." });

        if (rating is < 1 or > 5) return BadRequest(new { message = "Choisissez de une à cinq étoiles." });
        title = string.IsNullOrWhiteSpace(title) ? null : title.Trim();
        body = string.IsNullOrWhiteSpace(body) ? null : body.Trim();
        if (title?.Length > 120) return BadRequest(new { message = "Le titre ne peut dépasser 120 caractères." });
        if (body?.Length > 4000) return BadRequest(new { message = "Le commentaire ne peut dépasser 4000 caractères." });

        var review = await db.ProductReviews.IgnoreQueryFilters()
            .Include(r => r.Images)
            .FirstOrDefaultAsync(r => r.TenantId == target.TenantId && r.ProductId == target.ProductId && r.UserId == userId, ct);

        var keep = keepImageIds ?? [];
        var removed = review?.Images.Where(i => !keep.Contains(i.Id)).ToList() ?? [];
        var kept = (review?.Images.Count ?? 0) - removed.Count;
        var incoming = photos ?? [];
        if (kept + incoming.Count > MaxPhotos) return BadRequest(new { message = $"Au plus {MaxPhotos} photos par avis." });

        // Read and check every photograph before writing anything.
        var uploads = new List<(byte[] Bytes, string ContentType, string Extension)>();
        foreach (var photo in incoming)
        {
            if (photo.Length == 0 || photo.Length > MaxPhotoBytes)
                return BadRequest(new { message = "Chaque photo doit peser au plus 10 Mo." });
            using var buffer = new MemoryStream();
            await photo.CopyToAsync(buffer, ct);
            var bytes = buffer.ToArray();
            var type = MediaImportService.Sniff(bytes);
            if (type is null or "application/pdf")
                return BadRequest(new { message = "Seules les photos JPEG, PNG, GIF ou WebP sont acceptées." });
            uploads.Add((bytes, type, type switch { "image/png" => ".png", "image/gif" => ".gif", "image/webp" => ".webp", _ => ".jpg" }));
        }

        if (review is null)
        {
            review = new ProductReview { TenantId = target.TenantId, ProductId = target.ProductId, UserId = userId };
            db.ProductReviews.Add(review);
        }

        review.Rating = rating;
        review.Title = title;
        review.Body = body;
        review.UpdatedAt = DateTimeOffset.UtcNow;

        foreach (var image in removed)
        {
            review.Images.Remove(image);
            db.ProductReviewImages.Remove(image);
        }

        var order = review.Images.Count == 0 ? 0 : review.Images.Max(i => i.SortOrder) + 1;
        foreach (var (bytes, type, extension) in uploads)
        {
            var key = $"{target.TenantId}/avis/{Guid.NewGuid()}{extension}";
            try
            {
                await storage.WriteAsync(key, bytes, type, ct);
            }
            catch (InvalidOperationException)
            {
                return BadRequest(new { message = "Les photos ne peuvent pas être enregistrées pour le moment. Réessayez sans photo ou plus tard." });
            }
            review.Images.Add(new ProductReviewImage
            {
                TenantId = target.TenantId,
                ObjectKey = key,
                FileName = $"avis-{order + 1}{extension}",
                ContentType = type,
                SizeBytes = bytes.LongLength,
                SortOrder = order++,
            });
        }

        await db.SaveChangesAsync(ct);
        await ForgetAsync(removed.Select(i => i.ObjectKey));

        var saved = await ReviewGate.ReadAsync(db, storage, target.TenantId, target.ProductId, userId, ct);
        return Ok(saved.First());
    }

    [HttpDelete]
    public async Task<IActionResult> Delete([FromQuery] string slug, [FromQuery] Guid productId, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return Forbid();
        if (await ReviewGate.ResolveAsync(db, slug, productId, ct) is not { } target) return NotFound();

        var review = await db.ProductReviews.IgnoreQueryFilters()
            .Include(r => r.Images)
            .FirstOrDefaultAsync(r => r.TenantId == target.TenantId && r.ProductId == target.ProductId && r.UserId == userId, ct);
        if (review is null) return NoContent();

        var keys = review.Images.Select(i => i.ObjectKey).ToList();
        db.ProductReviews.Remove(review);
        await db.SaveChangesAsync(ct);
        await ForgetAsync(keys);
        return NoContent();
    }

    private Task<bool> IsMemberAsync(Guid tenantId, Guid userId, CancellationToken ct) =>
        db.TenantMemberships.IgnoreQueryFilters().AnyAsync(m => m.TenantId == tenantId && m.UserId == userId, ct);

    /// <summary>Best effort: a file left behind costs a few kilobytes, a failed save costs the review.</summary>
    private async Task ForgetAsync(IEnumerable<string> keys)
    {
        foreach (var key in keys)
        {
            try { await storage.DeleteAsync(key); }
            catch (Exception) { /* left in the bucket */ }
        }
    }
}
