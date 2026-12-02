using System.Linq.Expressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Auth;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Products;

/// <summary>
/// The product catalogue.
///
/// Staff only, including for reading: a product carries what the company paid for it and the
/// margin it takes, and a customer with access to their own project has no business reading
/// either. What a visitor may see of the catalogue is the public page's business, not this one's.
/// </summary>
[ApiController]
[Route("api/products")]
[StaffOnly]
[Authorize(Roles = Roles.Staff)]
[RequireActiveSubscription]
public class ProductsController(
    VextaDbContext db,
    ICurrentUserService currentUser,
    IR2StorageService storage,
    MediaImportService importer) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<ProductDto>>> List(
        [FromQuery] PagingQuery query,
        [FromQuery] Guid? categoryId,
        [FromQuery] Guid? subCategoryId,
        [FromQuery] bool? lowStock,
        [FromQuery] Guid? parentId,
        [FromQuery] string? variants,
        [FromQuery] bool? tracked,
        CancellationToken ct)
    {
        var products = db.Products.AsNoTracking().AsQueryable();

        // Inventaire › Suivis d'inventaires: only the products whose stock is counted.
        if (tracked == true) products = products.Where(p => p.TracksInventory);

        // A variant belongs on its parent's page, not beside it in the catalogue: a product
        // sold in four lengths would otherwise fill the list with four near-identical rows and
        // bury everything else. Asking for a parent is asking for exactly those rows.
        //
        // Inventaire asks otherwise, by name: "inclure" lists every variant right under its
        // parent, "seules" lists only the variants. Anything else keeps the catalogue as it was.
        var withVariants = variants == "inclure";
        products = parentId is { } parent
            ? products.Where(p => p.ParentProductId == parent)
            : variants switch
            {
                "inclure" => products,
                "seules" => products.Where(p => p.ParentProductId != null),
                _ => products.Where(p => p.ParentProductId == null)
            };

        // A variant often carries no category of its own and is filed under its parent's.
        if (categoryId is not null)
        {
            products = products.Where(p => p.CategoryId == categoryId
                || (p.CategoryId == null && p.ParentProduct != null && p.ParentProduct.CategoryId == categoryId));
        }

        if (subCategoryId is not null)
        {
            products = products.Where(p => p.SubCategoryId == subCategoryId
                || (p.SubCategoryId == null && p.ParentProduct != null && p.ParentProduct.SubCategoryId == subCategoryId));
        }

        if (lowStock == true)
        {
            // Nothing to be under for a product that is not counted, and nothing to be under
            // without a minimum either — both would answer "low" for every row.
            products = products.Where(p =>
                p.TracksInventory && p.MinimumQuantity != null && p.QuantityOnHand <= p.MinimumQuantity);
        }

        products = Matching(products, query.Search);

        var totalCount = await products.CountAsync(ct);

        // Each variant straight after its parent: sorted by the family's name first.
        var ordered = withVariants || variants == "seules"
            ? products
                .OrderBy(p => p.ParentProduct != null ? p.ParentProduct.Title : p.Title)
                .ThenBy(p => p.ParentProductId != null)
                .ThenBy(p => p.Title)
            : products.OrderBy(p => p.Title);

        var items = await ordered
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .Select(ToDto())
            .ToListAsync(ct);

        return Ok(new PagedResult<ProductDto>
        {
            Items = await WithImagesAsync(await WithReservedAsync(items, ct), ct),
            Page = query.Page,
            PageSize = query.PageSize,
            TotalCount = totalCount
        });
    }

    /// <summary>
    /// The products to order: counted, with a minimum, and below it once what is already on
    /// order is added to what is available. Variants included, since each holds its own stock.
    /// </summary>
    [HttpGet("a-commander")]
    public async Task<ActionResult<List<ProductDto>>> ToReorder(CancellationToken ct)
    {
        var candidates = await db.Products.AsNoTracking()
            .Where(p => p.TracksInventory && !p.IsParent && p.MinimumQuantity != null)
            .OrderBy(p => p.Title)
            .Select(ToDto())
            .ToListAsync(ct);

        var withQuantities = await WithReservedAsync(candidates, ct);
        return Ok(withQuantities
            .Where(p => p.QuantityAvailable + p.QuantityOnOrder < p.MinimumQuantity)
            .ToList());
    }

    /// <summary>
    /// The catalogue as the invoice line picker searches it: a few columns, matched on anything
    /// someone would have in front of them — the name, the company's own code, the barcode as
    /// scanned, or the article number read off a shelf label.
    /// </summary>
    [HttpGet("search")]
    public async Task<ActionResult<List<ProductSearchResultDto>>> Search(
        [FromQuery] string? term, [FromQuery] int take, CancellationToken ct)
    {
        var limit = take is > 0 and <= 50 ? take : 20;

        // A parent is not sold: its variants are, so they are what a line can pick.
        var items = await Matching(db.Products.AsNoTracking().Where(p => !p.IsParent), term)
            .OrderBy(p => p.Title)
            .Take(limit)
            .Select(p => new
            {
                p.Id,
                p.Number,
                p.Code,
                p.Title,
                p.Unit,
                CategoryName = p.Category == null ? null : p.Category.Name,
                p.PurchasePrice,
                p.MarginPercent,
                p.SellingPrice,
                p.TracksInventory,
                p.QuantityOnHand
            })
            .ToListAsync(ct);

        var reserved = await ReservedAsync(items.Select(i => i.Id).ToList(), ct);

        return Ok(items.ConvertAll(i => new ProductSearchResultDto(
            i.Id,
            i.Number,
            i.Code,
            i.Title,
            i.Unit,
            i.CategoryName,
            i.PurchasePrice,
            i.MarginPercent,
            i.SellingPrice,
            i.TracksInventory,
            i.QuantityOnHand - reserved.GetValueOrDefault(i.Id))));
    }

    /// <summary>
    /// The catalogue as the advanced search shows it: by category, with each product's first
    /// picture, so a part is found by looking rather than by remembering its name.
    /// </summary>
    [HttpGet("parcourir")]
    public async Task<ActionResult<List<ProductBrowseDto>>> Browse(
        [FromQuery] string? term, [FromQuery] Guid? categoryId, [FromQuery] Guid? subCategoryId, CancellationToken ct)
    {
        var products = Matching(db.Products.AsNoTracking().Where(p => !p.IsParent), term);
        if (categoryId is not null) products = products.Where(p => p.CategoryId == categoryId);
        if (subCategoryId is not null) products = products.Where(p => p.SubCategoryId == subCategoryId);

        var rows = await products.OrderBy(p => p.Title).Take(60)
            .Select(p => new
            {
                p.Id, p.Number, p.Code, p.Title, p.Unit, p.CategoryId,
                CategoryName = p.Category == null ? null : p.Category.Name,
                SubCategoryName = p.SubCategory == null ? null : p.SubCategory.Name,
                p.PurchasePrice, p.MarginPercent, p.SellingPrice, p.TracksInventory, p.QuantityOnHand,
                Image = p.Images.OrderBy(i => i.SortOrder)
                    .Select(i => new { i.MediaAsset!.ObjectKey, i.MediaAsset!.FileName }).FirstOrDefault()
            })
            .ToListAsync(ct);

        var result = new List<ProductBrowseDto>(rows.Count);
        foreach (var r in rows)
        {
            string? url = null;
            if (r.Image is { } image)
            {
                try { url = await storage.CreateDownloadUrlAsync(image.ObjectKey, image.FileName, ct); }
                catch (InvalidOperationException) { url = null; }
            }
            result.Add(new ProductBrowseDto(r.Id, r.Number, r.Code, r.Title, r.Unit, r.CategoryId, r.CategoryName,
                r.SubCategoryName, r.PurchasePrice, r.MarginPercent, r.SellingPrice, r.TracksInventory, r.QuantityOnHand, url));
        }
        return Ok(result);
    }

    /// <summary>
    /// A copy of a product to start the next one from: the same filing, prices, unit and
    /// pictures, under the next number. No stock: what is on the shelf belongs to the original.
    /// </summary>
    [Authorize(Roles = Roles.Managers)]
    [HttpPost("{id:guid}/dupliquer")]
    [RequireBusinessTenant]
    public async Task<ActionResult<ProductDto>> Duplicate(Guid id, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        var source = await db.Products.AsNoTracking().Include(p => p.Images).FirstOrDefaultAsync(p => p.Id == id, ct);
        if (source is null) return NotFound();

        var copy = new Product
        {
            TenantId = tenantId,
            Number = await NextNumberAsync(tenantId, ct),
            Code = null,
            Title = source.Title.Length > 190 ? source.Title : $"{source.Title} (copie)",
            Description = source.Description,
            Unit = source.Unit,
            CategoryId = source.CategoryId,
            SubCategoryId = source.SubCategoryId,
            MinimumQuantity = source.MinimumQuantity,
            MaximumQuantity = source.MaximumQuantity,
            TracksInventory = source.TracksInventory,
            IsManufactured = source.IsManufactured,
            IsParent = source.IsParent,
            PurchasePrice = source.PurchasePrice,
            MarginPercent = source.MarginPercent,
            SellingPrice = source.SellingPrice,
            InstallationMinutes = source.InstallationMinutes,
            Note = source.Note,
            ParentProductId = source.ParentProductId,
            IsPublic = false
        };
        // The same pictures, pointed at again rather than copied.
        foreach (var image in source.Images.OrderBy(i => i.SortOrder))
            copy.Images.Add(new ProductImage
            {
                TenantId = tenantId, MediaAssetId = image.MediaAssetId, SortOrder = image.SortOrder,
                Name = image.Name, IsPrimary = image.IsPrimary
            });

        db.Products.Add(copy);
        if (copy.PurchasePrice is not null || copy.MarginPercent is not null || copy.SellingPrice is not null)
            AddPriceEntry(copy, tenantId);
        await db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(Get), new { id = copy.Id }, await GetDtoAsync(copy.Id, ct));
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ProductDto>> Get(Guid id, CancellationToken ct)
    {
        var product = await GetDtoAsync(id, ct);
        return product is null ? NotFound() : Ok(product);
    }

    /// <summary>What the product's own page needs for its rail: how many rows sit behind each tab.</summary>
    [HttpGet("{id:guid}/summary")]
    public async Task<ActionResult<ProductSummaryDto>> Summary(Guid id, CancellationToken ct)
    {
        var counts = await db.Products.AsNoTracking()
            .Where(p => p.Id == id)
            // Purchases have no records yet and count zero rather than being left out, so the
            // rail says what a product will carry.
            .Select(p => new ProductSectionCountsDto(
                p.Images.Count,
                p.Variants.Count,
                p.Suppliers.Count,
                p.StockHistory.Count,
                p.PriceHistory.Count,
                0))
            .FirstOrDefaultAsync(ct);

        return counts is null ? NotFound() : Ok(new ProductSummaryDto(counts));
    }

    [Authorize(Roles = Roles.Managers)]
    [HttpPost]
    [RequireBusinessTenant]
    public async Task<ActionResult<ProductDto>> Create(SaveProductRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        if (await ProblemAsync(request, ct) is { } problem) return BadRequest(new { message = problem });

        var mode = await MarginModeAsync(ct);
        var (purchasePrice, marginPercent, sellingPrice) = Price(request, mode);

        var product = new Product
        {
            TenantId = tenantId,
            Number = await NextNumberAsync(tenantId, ct),
            Code = Clean(request.Code),
            Title = request.Title.Trim(),
            Description = Clean(request.Description),
            Unit = Clean(request.Unit),
            CategoryId = request.CategoryId,
            SubCategoryId = request.SubCategoryId,
            Barcode = Clean(request.Barcode),
            MinimumQuantity = request.MinimumQuantity,
            MaximumQuantity = request.MaximumQuantity,
            TracksInventory = request.TracksInventory && !request.IsParent,
            IsManufactured = request.IsManufactured,
            IsParent = request.IsParent,
            QuantityOnHand = request.IsParent ? 0m : request.QuantityOnHand,
            PurchasePrice = purchasePrice,
            MarginPercent = marginPercent,
            SellingPrice = sellingPrice,
            InstallationMinutes = request.InstallationMinutes,
            Note = Clean(request.Note),
            ParentProductId = request.ParentProductId,
            IsPublic = request.IsPublic,
            WarehouseId = request.WarehouseId,
            BinLocation = Clean(request.BinLocation),
            AllowsPickup = request.AllowsPickup,
            AllowsLocalDelivery = request.AllowsLocalDelivery,
            AllowsShipping = request.AllowsShipping
        };

        db.Products.Add(product);

        if (purchasePrice is not null || marginPercent is not null || sellingPrice is not null)
        {
            AddPriceEntry(product, tenantId);
        }

        // The quantity typed on the form is a movement like any other, so the history starts
        // with it rather than with a figure nobody can account for.
        if (product.QuantityOnHand != 0m)
        {
            AddStockEntry(product, tenantId, product.QuantityOnHand, "Quantité initiale");
        }

        await db.SaveChangesAsync(ct);

        var dto = await GetDtoAsync(product.Id, ct);
        return CreatedAtAction(nameof(Get), new { id = product.Id }, dto);
    }

    [Authorize(Roles = Roles.Managers)]
    [HttpPut("{id:guid}")]
    public async Task<ActionResult<ProductDto>> Update(Guid id, SaveProductRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();

        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (product is null) return NotFound();
        if (await ProblemAsync(request, ct, id) is { } problem) return BadRequest(new { message = problem });

        var mode = await MarginModeAsync(ct);
        var (purchasePrice, marginPercent, sellingPrice) = Price(request, mode);

        var pricesMoved = product.PurchasePrice != purchasePrice
            || product.MarginPercent != marginPercent
            || product.SellingPrice != sellingPrice;

        product.Code = Clean(request.Code);
        product.Title = request.Title.Trim();
        product.Description = Clean(request.Description);
        product.Unit = Clean(request.Unit);
        product.CategoryId = request.CategoryId;
        product.SubCategoryId = request.SubCategoryId;
        product.Barcode = Clean(request.Barcode);
        product.MinimumQuantity = request.MinimumQuantity;
        product.MaximumQuantity = request.MaximumQuantity;
        product.TracksInventory = request.TracksInventory && !request.IsParent;
        product.IsManufactured = request.IsManufactured;
        product.IsParent = request.IsParent;
        product.PurchasePrice = purchasePrice;
        product.MarginPercent = marginPercent;
        product.SellingPrice = sellingPrice;
        product.InstallationMinutes = request.InstallationMinutes;
        product.Note = Clean(request.Note);
        product.ParentProductId = request.ParentProductId;
        product.WarehouseId = request.WarehouseId;
        product.BinLocation = Clean(request.BinLocation);
        product.AllowsPickup = request.AllowsPickup;
        product.AllowsLocalDelivery = request.AllowsLocalDelivery;
        product.AllowsShipping = request.AllowsShipping;
        product.IsPublic = request.IsPublic;
        product.UpdatedAt = DateTimeOffset.UtcNow;

        // The form carries the quantity, so an edit can move it. The difference is written as a
        // movement rather than applied quietly: a stock figure with no entry behind it is the
        // one number in the history nobody can explain.
        var difference = request.QuantityOnHand - product.QuantityOnHand;
        if (difference != 0m)
        {
            product.QuantityOnHand = request.QuantityOnHand;
            AddStockEntry(product, tenantId, difference, "Correction depuis la fiche");
        }

        if (pricesMoved) AddPriceEntry(product, tenantId);

        await db.SaveChangesAsync(ct);
        return Ok(await GetDtoAsync(id, ct));
    }

    [Authorize(Roles = Roles.Managers)]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (product is null) return NotFound();

        // Refused with the count rather than cascading: the variants hold real stock of their
        // own, and taking them out with their parent is not what anyone meant by deleting one
        // catalogue entry.
        var variants = await db.Products.CountAsync(p => p.ParentProductId == id, ct);
        if (variants > 0)
        {
            return Conflict(new
            {
                message = variants == 1
                    ? "Ce produit a une variante. Supprimez-la d'abord."
                    : $"Ce produit a {variants} variantes. Supprimez-les d'abord."
            });
        }

        db.Products.Remove(product);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("{id:guid}/variants")]
    public async Task<ActionResult<List<ProductDto>>> Variants(Guid id, CancellationToken ct)
    {
        if (!await db.Products.AnyAsync(p => p.Id == id, ct)) return NotFound();

        var items = await db.Products.AsNoTracking()
            .Where(p => p.ParentProductId == id)
            .OrderBy(p => p.Title)
            .Select(ToDto())
            .ToListAsync(ct);

        return Ok(await WithReservedAsync(items, ct));
    }

    [HttpGet("{id:guid}/images")]
    public async Task<ActionResult<List<ProductImageDto>>> Images(Guid id, CancellationToken ct)
    {
        if (!await db.Products.AnyAsync(p => p.Id == id, ct)) return NotFound();
        return Ok(await ImagesAsync(id, ct));
    }

    [Authorize(Roles = Roles.Managers)]
    [HttpPost("{id:guid}/images")]
    [RequireBusinessTenant]
    public async Task<ActionResult<List<ProductImageDto>>> SaveImages(
        Guid id, SaveProductImagesRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();

        if (request.Images is null && request.MediaAssetIds is null && (request.Url ?? request.ImageUrl ?? request.Base64) is not null)
        {
            return await ImportImage(id, new ImportProductImageRequest(
                request.Url ?? request.ImageUrl, request.Base64, null, null, request.IsPrimary), ct);
        }

        var product = await db.Products.Include(p => p.Images).FirstOrDefaultAsync(p => p.Id == id, ct);
        if (product is null) return NotFound();

        // With names and a main picture, or the bare ids of an older screen, which keeps the
        // names already given and the main picture it had.
        var previous = product.Images.ToDictionary(i => i.MediaAssetId);
        var inputs = (request.Images
                ?? (request.MediaAssetIds ?? []).Select(assetId => new ProductImageInput(
                    assetId,
                    previous.GetValueOrDefault(assetId)?.Name,
                    previous.GetValueOrDefault(assetId)?.IsPrimary ?? false)).ToList())
            .DistinctBy(i => i.MediaAssetId)
            .ToList();
        if (inputs.Any(i => i.Name?.Trim().Length > 200))
            return BadRequest(new { message = "Le nom d'une image ne peut pas dépasser 200 caractères." });

        // One main picture, placed first: the one chosen, or the first one when none was.
        var primary = inputs.FirstOrDefault(i => i.IsPrimary) ?? inputs.FirstOrDefault();
        if (primary is not null) inputs = [primary, .. inputs.Where(i => i != primary)];
        var ids = inputs.ConvertAll(i => i.MediaAssetId);

        // Checked against this tenant's own library — the query filter is what makes a foreign
        // id simply not exist here, rather than something that can be pinned to a product and
        // then read through it.
        var known = await db.MediaAssets.AsNoTracking()
            .Where(m => ids.Contains(m.Id))
            .Select(m => m.Id)
            .ToListAsync(ct);

        if (known.Count != ids.Count)
        {
            return BadRequest(new { message = "Une des images téléversées est introuvable." });
        }

        db.ProductImages.RemoveRange(product.Images);
        product.Images.Clear();

        // Added through the DbSet rather than onto the parent's collection, which looks like a
        // detail and is not: these rows carry a client-generated Guid key, and EF reads a key
        // that is already set as "this row exists". Reached through a navigation it was marked
        // Modified instead of Added, so the save issued an UPDATE for a line that had never
        // been inserted — nought rows affected, and the whole request failed with a
        // concurrency error. Add() states the intent and leaves nothing to infer.
        db.ProductImages.AddRange(inputs.Select((input, index) => new ProductImage
        {
            TenantId = tenantId,
            ProductId = product.Id,
            MediaAssetId = input.MediaAssetId,
            Name = Clean(input.Name),
            IsPrimary = index == 0,
            SortOrder = index
        }));

        product.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(await ImagesAsync(id, ct));
    }

    /// <summary>
    /// One picture, from its address or as base64, added to the product's images — beside the ones
    /// it already has, never in their place. The way an assistant adds a product's photo in one
    /// call, since it cannot send bytes to the browser's signed upload.
    /// </summary>
    [Authorize(Roles = Roles.Managers)]
    [HttpPost("{id:guid}/images/importer")]
    // The names an assistant tries before reading the route list: each one answering the same
    // beats a string of 404s and a model concluding the feature does not exist.
    [HttpPost("{id:guid}/images/import")]
    [HttpPost("{id:guid}/images/from-url")]
    [HttpPost("{id:guid}/images/url")]
    [HttpPost("{id:guid}/images/upload")]
    [HttpPost("{id:guid}/images/upload-url")]
    [HttpPost("{id:guid}/images/televerser")]
    [HttpPost("{id:guid}/image")]
    [HttpPost("{id:guid}/image/import")]
    [HttpPost("{id:guid}/image/importer")]
    [HttpPost("~/api/produits/{id:guid}/images/importer")]
    [HttpPost("~/api/produits/{id:guid}/images/import")]
    [HttpPost("~/api/produits/{id:guid}/images")]
    [RequireBusinessTenant]
    public async Task<ActionResult<List<ProductImageDto>>> ImportImage(
        Guid id, ImportProductImageRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        if (!await db.Products.AnyAsync(p => p.Id == id, ct)) return NotFound(new { message = "Ce produit n'existe pas." });

        var (asset, error) = await importer.ImportAsync(
            tenantId, currentUser.UserId, request.Url ?? request.ImageUrl, request.Base64 ?? request.ImageBase64,
            request.Nom ?? request.FileName ?? request.Name, ct);
        if (asset is null) return BadRequest(new { message = error });

        var existing = await db.ProductImages.Where(i => i.ProductId == id).ToListAsync(ct);
        // The first picture a product gets is its main one, whatever was asked.
        var primary = request.IsPrimary || existing.Count == 0;
        if (primary)
        {
            foreach (var image in existing) image.IsPrimary = false;
        }

        db.ProductImages.Add(new ProductImage
        {
            TenantId = tenantId,
            ProductId = id,
            MediaAssetId = asset.Id,
            Name = Clean(request.Name),
            IsPrimary = primary,
            // A main picture goes first, as SaveImages puts it; any other goes last.
            SortOrder = primary ? existing.Select(i => i.SortOrder).DefaultIfEmpty(0).Min() - 1 : existing.Select(i => i.SortOrder).DefaultIfEmpty(-1).Max() + 1,
        });

        var product = await db.Products.FirstAsync(p => p.Id == id, ct);
        product.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(await ImagesAsync(id, ct));
    }

    [HttpGet("{id:guid}/stock")]
    public async Task<ActionResult<List<ProductStockEntryDto>>> Stock(Guid id, CancellationToken ct)
    {
        if (!await db.Products.AnyAsync(p => p.Id == id, ct)) return NotFound();

        var items = await db.ProductStockEntries.AsNoTracking()
            .Where(h => h.ProductId == id)
            .OrderByDescending(h => h.CreatedAt)
            .Select(h => new ProductStockEntryDto(
                h.Id,
                h.QuantityChange,
                h.QuantityAfter,
                h.Reason,
                db.Users.Where(u => u.Id == h.CreatedById)
                    .Select(u => u.FirstName + " " + u.LastName)
                    .FirstOrDefault(),
                h.CreatedAt))
            .ToListAsync(ct);

        return Ok(items);
    }

    /// <summary>
    /// A delivery, a count, a correction. The movement and the new quantity on the shelf are
    /// saved together: two SaveChanges would make it possible to have one without the other.
    /// </summary>
    [Authorize(Roles = Roles.Managers)]
    [HttpPost("{id:guid}/stock")]
    [RequireBusinessTenant]
    public async Task<ActionResult<List<ProductStockEntryDto>>> AddStock(
        Guid id, ProductStockMovementRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();

        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (product is null) return NotFound();

        if (request.QuantityChange == 0m)
        {
            return BadRequest(new { message = "Indiquez une quantité autre que zéro." });
        }

        if (request.Reason is { Length: > 200 })
        {
            return BadRequest(new { message = "La raison est trop longue." });
        }

        product.QuantityOnHand += request.QuantityChange;
        product.UpdatedAt = DateTimeOffset.UtcNow;
        AddStockEntry(product, tenantId, request.QuantityChange, Clean(request.Reason));

        await db.SaveChangesAsync(ct);
        return await Stock(id, ct);
    }

    /// <summary>Who sells the product, the usual one first.</summary>
    [HttpGet("{id:guid}/fournisseurs")]
    public async Task<ActionResult<List<ProductSupplierDto>>> Suppliers(Guid id, CancellationToken ct)
    {
        if (!await db.Products.AnyAsync(p => p.Id == id, ct)) return NotFound();
        return Ok(await db.ProductSuppliers.AsNoTracking()
            .Where(s => s.ProductId == id)
            .OrderByDescending(s => s.IsPreferred).ThenBy(s => s.Supplier!.Name)
            .Select(s => new ProductSupplierDto(
                s.Id, s.SupplierId, s.Supplier!.Name, s.SupplierCode, s.Cost, s.LeadTimeDays, s.IsPreferred, s.Note))
            .ToListAsync(ct));
    }

    /// <summary>Replaces the product's whole list of suppliers.</summary>
    [Authorize(Roles = Roles.Managers)]
    [HttpPut("{id:guid}/fournisseurs")]
    public async Task<ActionResult<List<ProductSupplierDto>>> SaveSuppliers(
        Guid id, List<SaveProductSupplierRequest> request, CancellationToken ct)
    {
        var product = await db.Products.Include(p => p.Suppliers).FirstOrDefaultAsync(p => p.Id == id, ct);
        if (product is null) return NotFound();
        if (request.Count > 50) return BadRequest(new { message = "Au plus 50 fournisseurs par produit." });
        if (request.Select(r => r.SupplierId).Distinct().Count() != request.Count)
            return BadRequest(new { message = "Un fournisseur ne peut être inscrit qu'une fois." });
        if (request.Any(r => r.Cost < 0 || r.LeadTimeDays is < 0 or > 3650))
            return BadRequest(new { message = "Le prix et le délai ne peuvent pas être négatifs." });

        var supplierIds = request.Select(r => r.SupplierId).ToList();
        var known = await db.Suppliers.Where(s => supplierIds.Contains(s.Id)).Select(s => s.Id).ToListAsync(ct);
        if (known.Count != supplierIds.Count) return BadRequest(new { message = "Fournisseur introuvable." });

        // Only one usual supplier: the first one ticked wins.
        var preferred = request.FirstOrDefault(r => r.IsPreferred)?.SupplierId;

        foreach (var gone in product.Suppliers.Where(s => !supplierIds.Contains(s.SupplierId)).ToList())
            db.ProductSuppliers.Remove(gone);

        foreach (var item in request)
        {
            var row = product.Suppliers.FirstOrDefault(s => s.SupplierId == item.SupplierId);
            if (row is null)
            {
                row = new ProductSupplier { TenantId = product.TenantId, ProductId = product.Id, SupplierId = item.SupplierId };
                db.ProductSuppliers.Add(row);
            }
            row.SupplierCode = Clean(item.SupplierCode);
            row.Cost = item.Cost;
            row.LeadTimeDays = item.LeadTimeDays;
            row.IsPreferred = item.SupplierId == preferred;
            row.Note = Clean(item.Note);
            row.UpdatedAt = DateTimeOffset.UtcNow;
        }

        await db.SaveChangesAsync(ct);
        return await Suppliers(id, ct);
    }

    [HttpGet("{id:guid}/prices")]
    public async Task<ActionResult<List<ProductPriceEntryDto>>> Prices(Guid id, CancellationToken ct)
    {
        if (!await db.Products.AnyAsync(p => p.Id == id, ct)) return NotFound();

        var items = await db.ProductPriceEntries.AsNoTracking()
            .Where(h => h.ProductId == id)
            .OrderByDescending(h => h.CreatedAt)
            .Select(h => new ProductPriceEntryDto(
                h.Id,
                h.PurchasePrice,
                h.MarginPercent,
                h.SellingPrice,
                db.Users.Where(u => u.Id == h.ChangedById)
                    .Select(u => u.FirstName + " " + u.LastName)
                    .FirstOrDefault(),
                h.CreatedAt))
            .ToListAsync(ct);

        return Ok(items);
    }

    /// <summary>
    /// What someone would have in front of them: the name, the company's own code, the barcode
    /// as scanned, or the article number — typed either as 12 or as A-0012, which is how it is
    /// read off a label.
    /// </summary>
    private static IQueryable<Product> Matching(IQueryable<Product> products, string? search)
    {
        if (string.IsNullOrWhiteSpace(search)) return products;

        var term = search.Trim();
        var digits = new string(term.Where(char.IsDigit).ToArray());
        var number = int.TryParse(digits, out var parsed) ? parsed : (int?)null;

        // ILike, not Contains: Contains becomes a case-sensitive LIKE on Postgres, so typing
        // "bardeau" found nothing while "Bardeau" did. Nobody searches a catalogue in the case
        // the catalogue was typed in.
        var pattern = $"%{term}%";

        return products.Where(p =>
            EF.Functions.ILike(p.Title, pattern)
            || (p.Code != null && EF.Functions.ILike(p.Code, pattern))
            || (p.Barcode != null && EF.Functions.ILike(p.Barcode, pattern))
            || (number != null && p.Number == number));
    }

    /// <summary>
    /// Max + 1, not count + 1: deleting a product must not hand its number to the next one.
    /// The unique index is what makes a simultaneous creation fail rather than collide silently.
    /// </summary>
    private async Task<int> NextNumberAsync(Guid tenantId, CancellationToken ct)
    {
        var highest = await db.Products.IgnoreQueryFilters()
            .Where(p => p.TenantId == tenantId)
            .MaxAsync(p => (int?)p.Number, ct) ?? 0;

        return highest + 1;
    }

    /// <summary>
    /// The company's margin convention. Missing settings mean the company has not said yet, and
    /// markup on cost is what a contractor means by "la marge" when nobody has asked them.
    /// </summary>
    private async Task<MarginMode> MarginModeAsync(CancellationToken ct) =>
        await db.BillingSettings.AsNoTracking()
            .Where(b => b.TenantId == currentUser.TenantId)
            .Select(b => (MarginMode?)b.MarginMode)
            .FirstOrDefaultAsync(ct) ?? MarginMode.Multiplication;

    /// <summary>
    /// The three figures, with the missing one worked out from the other two. A price that was
    /// typed by hand is never overwritten: a figure rounded to something sellable is the price,
    /// and the margin is then whatever it is.
    /// </summary>
    private static (decimal? Purchase, decimal? Margin, decimal? Selling) Price(
        SaveProductRequest request, MarginMode mode)
    {
        var purchase = request.PurchasePrice;
        var margin = request.MarginPercent;
        var selling = request.SellingPrice;

        if (selling is null && purchase is not null && margin is not null)
        {
            selling = Pricing.SellingPrice(purchase, margin, mode);
        }
        else if (margin is null && purchase is not null && selling is not null)
        {
            margin = Pricing.MarginPercent(purchase, selling, mode);
        }

        return (purchase, margin, selling);
    }

    private async Task<string?> ProblemAsync(SaveProductRequest request, CancellationToken ct, Guid? id = null)
    {
        if (string.IsNullOrWhiteSpace(request.Title)) return "Le titre est obligatoire.";
        if (request.Title.Trim().Length > 200) return "Le titre est trop long.";
        if (request.Code is { Length: > 60 }) return "Le code est trop long.";
        if (request.Barcode is { Length: > 64 }) return "Le code à barres est trop long.";

        // 20, like the column: an abbreviation is what a unit is, and anything longer is a
        // sentence that would be truncated by the database rather than refused here.
        if (request.Unit is { Length: > 20 }) return "L'unité est trop longue.";

        if (request.PurchasePrice is < 0 || request.SellingPrice is < 0)
        {
            return "Un prix ne peut pas être négatif.";
        }

        if (request.MinimumQuantity is < 0 || request.MaximumQuantity is < 0)
        {
            return "Une quantité ne peut pas être négative.";
        }

        if (request.MinimumQuantity is { } min && request.MaximumQuantity is { } max && min > max)
        {
            return "Le minimum ne peut pas dépasser le maximum.";
        }

        if (request.InstallationMinutes is < 0) return "Le temps d'installation ne peut pas être négatif.";

        if (request.CategoryId is { } categoryId)
        {
            if (!await db.ProductCategories.AnyAsync(c => c.Id == categoryId, ct))
            {
                return "Cette catégorie n'existe pas.";
            }

            if (request.SubCategoryId is { } subCategoryId
                && !await db.ProductSubCategories.AnyAsync(s => s.Id == subCategoryId && s.CategoryId == categoryId, ct))
            {
                return "Cette sous-catégorie n'appartient pas à la catégorie choisie.";
            }
        }
        else if (request.SubCategoryId is not null)
        {
            return "Choisissez une catégorie avant une sous-catégorie.";
        }

        if (request.IsParent && request.ParentProductId is not null)
            return "Une variante ne peut pas être elle-même un produit parent.";

        if (request.BinLocation is { Length: > 100 }) return "L'emplacement est trop long.";
        if (request.WarehouseId is { } warehouseId && !await db.Warehouses.AnyAsync(w => w.Id == warehouseId, ct))
            return "Cet entrepôt n'existe plus.";

        // Its variants would be left hanging under a product that no longer has any.
        if (!request.IsParent && id is { } self && await db.Products.AnyAsync(p => p.ParentProductId == self, ct))
            return "Ce produit a des variantes : supprimez-les avant de décocher « Produit parent ».";

        if (request.ParentProductId is { } parentId)
        {
            if (parentId == id) return "Un produit ne peut pas être sa propre variante.";

            var parent = await db.Products.AsNoTracking()
                .Where(p => p.Id == parentId)
                .Select(p => new { p.ParentProductId, p.IsParent })
                .FirstOrDefaultAsync(ct);

            if (parent is null) return "Le produit parent est introuvable.";
            if (!parent.IsParent) return "Cochez « Produit parent » sur ce produit avant de lui ajouter des variantes.";

            // One level, deliberately: a variant of a variant is a tree nobody can read off a
            // shelf label, and every screen would have to decide how deep to walk it.
            if (parent.ParentProductId is not null)
            {
                return "Une variante ne peut pas avoir ses propres variantes.";
            }
        }

        return null;
    }

    private void AddPriceEntry(Product product, Guid tenantId) =>
        db.ProductPriceEntries.Add(new ProductPriceEntry
        {
            TenantId = tenantId,
            ProductId = product.Id,
            PurchasePrice = product.PurchasePrice,
            MarginPercent = product.MarginPercent,
            SellingPrice = product.SellingPrice,
            ChangedById = currentUser.UserId
        });

    private void AddStockEntry(Product product, Guid tenantId, decimal change, string? reason) =>
        db.ProductStockEntries.Add(new ProductStockEntry
        {
            TenantId = tenantId,
            ProductId = product.Id,
            QuantityChange = change,
            // Stored with the movement so the history reads without replaying every row above it.
            QuantityAfter = product.QuantityOnHand,
            Reason = reason,
            CreatedById = currentUser.UserId
        });

    private async Task<ProductDto?> GetDtoAsync(Guid id, CancellationToken ct)
    {
        var dto = await db.Products.AsNoTracking()
            .Where(p => p.Id == id)
            .Select(ToDto())
            .FirstOrDefaultAsync(ct);

        if (dto is null) return null;

        return (await WithReservedAsync([dto], ct))[0];
    }

    /// <summary>The quantities computed on the way out: reserved, available, and on order.</summary>
    private async Task<List<ProductDto>> WithReservedAsync(List<ProductDto> items, CancellationToken ct)
    {
        if (items.Count == 0) return items;

        var ids = items.ConvertAll(i => i.Id);
        var reserved = await ReservedAsync(ids, ct);
        var onOrder = await OnOrderAsync(ids, ct);
        return items.ConvertAll(i => Reserve(i, reserved.GetValueOrDefault(i.Id), onOrder.GetValueOrDefault(i.Id)));
    }

    private static ProductDto Reserve(ProductDto dto, decimal reserved, decimal onOrder) =>
        dto with
        {
            QuantityReserved = reserved,
            QuantityAvailable = dto.QuantityOnHand - reserved,
            QuantityOnOrder = onOrder
        };

    /// <summary>
    /// What is coming: on every purchase order sent to a supplier and not fully received, the
    /// quantity ordered less what has already arrived. A draft is not an order yet, and a
    /// cancelled or received one has nothing left to bring.
    /// </summary>
    private async Task<Dictionary<Guid, decimal>> OnOrderAsync(List<Guid> productIds, CancellationToken ct)
    {
        if (productIds.Count == 0) return [];

        var lines = await db.PurchaseOrderLines.AsNoTracking()
            .Where(l => l.ProductId != null
                && productIds.Contains(l.ProductId.Value)
                && (l.PurchaseOrder!.Status == PurchaseOrderStatus.Envoyee
                    || l.PurchaseOrder!.Status == PurchaseOrderStatus.PartiellementRecue))
            .Select(l => new
            {
                ProductId = l.ProductId!.Value,
                Remaining = l.Quantity - (l.ReceiptLines.Sum(r => (decimal?)r.Quantity) ?? 0m)
            })
            .ToListAsync(ct);

        // Per line, never below zero: a line received with extra is not a credit on another.
        return lines
            .GroupBy(l => l.ProductId)
            .ToDictionary(g => g.Key, g => g.Sum(l => Math.Max(0m, l.Remaining)));
    }

    /// <summary>
    /// What is promised but not yet gone: the quantity on every material or equipment line of an
    /// invoice that has not been settled. Computed on the way out rather than stored, because a
    /// stored reservation is a number that drifts the first time someone edits an invoice.
    ///
    /// Provisional: once a project carries its own material lines, those reserve stock too, and
    /// this sum has to grow to include them. Invoices are the only thing that commits a product
    /// today.
    /// </summary>
    private async Task<Dictionary<Guid, decimal>> ReservedAsync(List<Guid> productIds, CancellationToken ct)
    {
        if (productIds.Count == 0) return [];

        return await db.InvoiceLines.AsNoTracking()
            .Where(l => l.ProductId != null
                && productIds.Contains(l.ProductId.Value)
                && (l.Kind == InvoiceLineKind.Materiaux || l.Kind == InvoiceLineKind.Equipement)
                && !l.Invoice!.StockDeducted
                && (l.Invoice!.Status == InvoiceStatus.Brouillon || l.Invoice!.Status == InvoiceStatus.Envoyee
                    || l.Invoice!.Status == InvoiceStatus.EnRetard || l.Invoice!.Status == InvoiceStatus.PartiellementPayee))
            .GroupBy(l => l.ProductId!.Value)
            .Select(g => new { ProductId = g.Key, Quantity = g.Sum(l => l.Quantity) })
            .ToDictionaryAsync(x => x.ProductId, x => x.Quantity, ct);
    }

    /// <summary>
    /// The photographs with a link each. A link that cannot be signed comes back null rather
    /// than failing the request: the product and its prices are still worth showing when the
    /// file storage is unreachable or has never been configured.
    /// </summary>
    private async Task<List<ProductDto>> WithImagesAsync(List<ProductDto> items, CancellationToken ct)
    {
        var ids = items.Select(p => p.Id).ToList();
        var primaries = await db.ProductImages.AsNoTracking()
            .Where(i => ids.Contains(i.ProductId))
            .OrderByDescending(i => i.IsPrimary).ThenBy(i => i.SortOrder)
            .Select(i => new { i.ProductId, i.MediaAsset!.ObjectKey, i.MediaAsset!.FileName })
            .ToListAsync(ct);
        var first = primaries.GroupBy(i => i.ProductId).ToDictionary(g => g.Key, g => g.First());
        if (first.Count == 0) return items;

        var result = new List<ProductDto>(items.Count);
        foreach (var item in items)
        {
            string? url = null;
            if (first.TryGetValue(item.Id, out var image))
            {
                try { url = await storage.CreateDownloadUrlAsync(image.ObjectKey, image.FileName, ct); }
                catch (InvalidOperationException) { }
            }
            result.Add(url is null ? item : item with { ImageUrl = url });
        }
        return result;
    }

    private async Task<List<ProductImageDto>> ImagesAsync(Guid productId, CancellationToken ct)
    {
        var rows = await db.ProductImages.AsNoTracking()
            .Where(i => i.ProductId == productId)
            .OrderBy(i => i.SortOrder)
            .Select(i => new
            {
                i.Id,
                i.MediaAssetId,
                i.SortOrder,
                i.Name,
                i.IsPrimary,
                i.MediaAsset!.FileName,
                i.MediaAsset!.ContentType,
                i.MediaAsset!.ObjectKey
            })
            .ToListAsync(ct);

        var images = new List<ProductImageDto>(rows.Count);

        foreach (var row in rows)
        {
            string? url = null;
            try
            {
                url = await storage.CreateDownloadUrlAsync(row.ObjectKey, row.FileName, ct);
            }
            catch (InvalidOperationException)
            {
                // Storage is not configured, or its credentials are wrong. Said once by the
                // page, not once per photograph.
            }

            images.Add(new ProductImageDto(
                row.Id, row.MediaAssetId, row.FileName, row.ContentType, url, row.SortOrder, row.Name, row.IsPrimary));
        }

        return images;
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static Expression<Func<Product, ProductDto>> ToDto() => p => new ProductDto(
        p.Id,
        p.Number,
        p.Code,
        p.Title,
        p.Description,
        p.Unit,
        p.CategoryId,
        p.Category == null ? null : p.Category.Name,
        p.SubCategoryId,
        p.SubCategory == null ? null : p.SubCategory.Name,
        p.Barcode,
        p.MinimumQuantity,
        p.MaximumQuantity,
        p.TracksInventory,
        p.QuantityOnHand,
        // Filled in once the reservations have been counted, which takes a query of its own.
        0m,
        p.QuantityOnHand,
        p.PurchasePrice,
        p.MarginPercent,
        p.SellingPrice,
        p.InstallationMinutes,
        p.Note,
        p.ParentProductId,
        p.ParentProduct == null ? null : p.ParentProduct.Title,
        p.Variants.Count,
        p.Images.Count,
        p.IsPublic,
        p.CreatedAt,
        p.UpdatedAt,
        0m,
        p.IsManufactured,
        p.IsParent,
        p.WarehouseId,
        p.Warehouse == null ? null : p.Warehouse.Name,
        p.BinLocation,
        null,
        p.AllowsPickup,
        p.AllowsLocalDelivery,
        p.AllowsShipping);
}
