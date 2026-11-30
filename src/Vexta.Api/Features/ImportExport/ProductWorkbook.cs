using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.ImportExport;

/// <summary>
/// Produits, with the two lists a product points at on their own tabs.
///
/// Categories are created on the fly from whatever the Produits sheet names, so a supplier's
/// price list can be pasted in without anybody having to set up the categories first. The two
/// extra tabs are there to rename or reorganise them deliberately, and to carry categories that
/// have no product in them yet.
/// </summary>
public class ProductWorkbook : IEntityWorkbook
{
    public string Slug => "produits";
    public string FileName => "produits";

    private const string Main = "Produits";
    private const string Categories = "Catégories";
    private const string SubCategories = "Sous-catégories";
    private const string SupplierProducts = "Produits fournisseurs";

    private static readonly string[] MainColumns =
    [
        "Code", "Titre", "Description", "Unité", "Catégorie", "Sous-catégorie", "Code-barres",
        "Suivi d'inventaire", "Quantité minimum", "Quantité maximum",
        "Prix d'achat", "Marge %", "Prix de vente", "Minutes d'installation", "Public", "Note",
        "Parent", "Variante de", "Image (URL)",
    ];

    private static readonly string[] SupplierProductColumns =
    [
        "Code produit", "Produit", "Fournisseur", "Code fournisseur", "Prix fournisseur", "Délai (jours)", "Principal", "Note",
    ];

    private static readonly string[] CategoryColumns = ["Catégorie"];
    private static readonly string[] SubCategoryColumns = ["Catégorie", "Sous-catégorie"];

    public IReadOnlyList<WorkbookSheet> Template() =>
    [
        new(Main, MainColumns,
            [
                ["GYP-12", "Gypse 1/2 po 4x8", "Panneau régulier", "feuille", "Matériaux", "Gypse",
                 "0628451002", "oui", "20", "200", "14.75", "25", "18.50", "15", "non", "", "non", "", ""],
                ["MO-INST", "Main-d'œuvre installation", "", "h", "Main-d'œuvre", "", "",
                 "non", "", "", "", "", "85.00", "", "non", "", "non", "", ""],
                ["PEINT", "Peinture intérieure", "Fini mat", "gallon", "Matériaux", "", "",
                 "non", "", "", "", "", "", "", "non", "", "oui", "", ""],
                ["PEINT-BL", "Peinture intérieure — Blanc", "", "gallon", "Matériaux", "", "",
                 "oui", "4", "24", "38.00", "30", "49.40", "", "non", "", "non", "PEINT", ""],
            ],
            "Une ligne par produit. Le code sert de clé ; sans code, c'est le titre. « Suivi d'inventaire » à non pour ce qui se vend à l'heure ou au mètre. « Parent » à oui pour un produit qui ne se vend pas lui-même mais par ses variantes ; « Variante de » donne le code (ou le titre) de son parent. « Image (URL) » : l'adresse d'une image sur le web (https://…), ajoutée aux images du produit. Un code déjà dans Vexta met ce produit à jour ; une cellule vide garde ce qui y était."),
        new(Categories, CategoryColumns, [["Matériaux"], ["Main-d'œuvre"]],
            "Les catégories citées dans l'onglet Produits sont créées automatiquement ; cet onglet sert à en ajouter d'avance."),
        new(SubCategories, SubCategoryColumns, [["Matériaux", "Gypse"], ["Matériaux", "Isolation"]],
            "La colonne « Catégorie » doit exister dans l'onglet Catégories ou dans l'onglet Produits."),
        new(SupplierProducts, SupplierProductColumns,
            [
                ["GYP-12", "Gypse 1/2 po 4x8", "Matériaux Laval", "CGC-12R", "13.90", "2", "oui", ""],
                ["GYP-12", "Gypse 1/2 po 4x8", "Quincaillerie Nord", "G12-48", "14.25", "1", "non", ""],
            ],
            "Qui vend chaque produit à l'entreprise. Le produit se retrouve par son code (ou son titre) ; un fournisseur qui n'existe pas encore est créé. Une ligne par produit et fournisseur."),
    ];

    public async Task<IReadOnlyList<WorkbookSheet>> ExportAsync(
        VextaDbContext db, Guid tenantId, CancellationToken ct)
    {
        var products = await db.Products.AsNoTracking()
            .Include(p => p.Category)
            .Include(p => p.SubCategory)
            .Include(p => p.ParentProduct)
            .OrderBy(p => p.Number)
            .ToListAsync(ct);

        var categories = await db.ProductCategories.AsNoTracking()
            .Include(c => c.SubCategories)
            .OrderBy(c => c.Name)
            .ToListAsync(ct);

        var supplierRows = await db.ProductSuppliers.AsNoTracking()
            .OrderBy(s => s.Product!.Number).ThenByDescending(s => s.IsPreferred).ThenBy(s => s.Supplier!.Name)
            .Select(s => new
            {
                s.Product!.Code, s.Product.Title, Supplier = s.Supplier!.Name, s.SupplierCode, s.Cost,
                s.LeadTimeDays, s.IsPreferred, s.Note,
            })
            .ToListAsync(ct);

        var rows = products.Select(p => (IReadOnlyList<string?>)
        [
            p.Code, p.Title, p.Description, p.Unit, p.Category?.Name, p.SubCategory?.Name, p.Barcode,
            Cell.Yes(p.TracksInventory), Cell.Money(p.MinimumQuantity), Cell.Money(p.MaximumQuantity),
            Cell.Money(p.PurchasePrice), Cell.Money(p.MarginPercent), Cell.Money(p.SellingPrice),
            p.InstallationMinutes?.ToString(), Cell.Yes(p.IsPublic), p.Note,
            Cell.Yes(p.IsParent), p.ParentProduct is { } parent ? parent.Code ?? parent.Title : null,
            // Pictures are kept in the library, behind links that expire: nothing to write here.
            null,
        ]).ToList();

        return
        [
            new(Main, MainColumns, rows),
            new(Categories, CategoryColumns,
                categories.Select(c => (IReadOnlyList<string?>)[c.Name]).ToList()),
            new(SubCategories, SubCategoryColumns,
                categories.SelectMany(c => c.SubCategories
                        .OrderBy(s => s.Name)
                        .Select(s => (IReadOnlyList<string?>)[c.Name, s.Name]))
                    .ToList()),
            new(SupplierProducts, SupplierProductColumns,
                supplierRows.Select(s => (IReadOnlyList<string?>)
                [
                    s.Code, s.Title, s.Supplier, s.SupplierCode, Cell.Money(s.Cost), s.LeadTimeDays?.ToString(),
                    Cell.Yes(s.IsPreferred), s.Note,
                ]).ToList()),
        ];
    }

    /// <summary>
    /// The products the file would change, named, so the person can say yes before their data
    /// is written over. The same matching as the import: the code when there is one, else the title.
    /// </summary>
    public async Task<IReadOnlyList<string>> PreviewUpdatesAsync(
        VextaDbContext db, IReadOnlyDictionary<string, IReadOnlyList<WorkbookRow>> sheets, CancellationToken ct)
    {
        var products = await db.Products.AsNoTracking().Select(p => new { p.Code, p.Title }).ToListAsync(ct);
        var codes = products.Where(p => !string.IsNullOrWhiteSpace(p.Code))
            .Select(p => WorkbookService.Normalise(p.Code)).ToHashSet();
        var titles = products.Select(p => WorkbookService.Normalise(p.Title)).ToHashSet();

        var names = new List<string>();
        foreach (var row in ClientWorkbook.Rows(sheets, Main))
        {
            var title = Cell.Text(row.Get("Titre"));
            if (title is null) continue;
            var code = Cell.Text(row.Get("Code"));
            var known = code is not null ? codes.Contains(WorkbookService.Normalise(code)) : titles.Contains(WorkbookService.Normalise(title));
            if (known) names.Add(code is null ? title : $"{code} — {title}");
        }
        return names.Distinct().ToList();
    }

    public async Task<ImportReport> ImportAsync(
        VextaDbContext db,
        Guid tenantId,
        IReadOnlyDictionary<string, IReadOnlyList<WorkbookRow>> sheets,
        CancellationToken ct)
    {
        var problems = new List<string>();
        int created = 0, updated = 0, skipped = 0;

        var categories = await db.ProductCategories.Include(c => c.SubCategories).ToListAsync(ct);
        var byCategory = categories
            .GroupBy(c => WorkbookService.Normalise(c.Name))
            .ToDictionary(g => g.Key, g => g.First());

        ProductCategory Category(string name)
        {
            var key = WorkbookService.Normalise(name);
            if (byCategory.TryGetValue(key, out var found)) return found;

            var category = new ProductCategory { TenantId = tenantId, Name = name.Trim() };
            db.ProductCategories.Add(category);
            byCategory[key] = category;
            return category;
        }

        ProductSubCategory SubCategory(ProductCategory parent, string name)
        {
            var key = WorkbookService.Normalise(name);
            var found = parent.SubCategories.FirstOrDefault(s => WorkbookService.Normalise(s.Name) == key);
            if (found is not null) return found;

            var sub = new ProductSubCategory { TenantId = tenantId, CategoryId = parent.Id, Name = name.Trim() };

            // Added to the DbSet, not only to the navigation: a row reached through the
            // collection of a category that already exists would be marked Modified rather than
            // Added, because it already carries a key, and the save would UPDATE a row that was
            // never inserted. Added to the collection too, so the next lookup in this same run
            // finds it.
            db.ProductSubCategories.Add(sub);
            parent.SubCategories.Add(sub);
            return sub;
        }

        foreach (var row in ClientWorkbook.Rows(sheets, Categories))
        {
            if (Cell.Text(row.Get("Catégorie")) is { } name) Category(name);
        }

        foreach (var row in ClientWorkbook.Rows(sheets, SubCategories))
        {
            var parent = Cell.Text(row.Get("Catégorie"));
            var child = Cell.Text(row.Get("Sous-catégorie"));
            if (parent is null || child is null)
            {
                problems.Add($"{SubCategories}, ligne {row.LineNumber} : il faut une catégorie et une sous-catégorie.");
                skipped++;
                continue;
            }

            SubCategory(Category(parent), child);
        }

        var products = await db.Products.ToListAsync(ct);
        var byCode = products
            .Where(p => !string.IsNullOrWhiteSpace(p.Code))
            .GroupBy(p => WorkbookService.Normalise(p.Code))
            .ToDictionary(g => g.Key, g => g.First());
        var byTitle = products
            .GroupBy(p => WorkbookService.Normalise(p.Title))
            .ToDictionary(g => g.Key, g => g.First());

        var number = products.Count == 0 ? 0 : products.Max(p => p.Number);

        // A variant names its parent, which may come further down the sheet: the links are made
        // once every row is read.
        var parentLinks = new List<(Product Variant, string Parent, int Line)>();
        var images = new List<PendingImage>();

        foreach (var row in ClientWorkbook.Rows(sheets, Main))
        {
            var title = Cell.Text(row.Get("Titre"));
            if (title is null)
            {
                problems.Add($"{Main}, ligne {row.LineNumber} : le titre est obligatoire.");
                skipped++;
                continue;
            }

            var code = Cell.Text(row.Get("Code"));

            // The code wins when there is one: two products may share a title, and a supplier's
            // list is keyed on the code the counter clerk reads out.
            // A code that is not in Vexta yet is a new product, even when another one has the same
            // title: matching it on the title would write over a product that is not this one.
            var product = code is not null
                ? byCode.GetValueOrDefault(WorkbookService.Normalise(code))
                : byTitle.GetValueOrDefault(WorkbookService.Normalise(title));
            var isNew = product is null;

            if (product is null)
            {
                product = new Product { TenantId = tenantId, Number = ++number, Title = title };
                db.Products.Add(product);
                if (code is not null) byCode[WorkbookService.Normalise(code)] = product;
                byTitle[WorkbookService.Normalise(title)] = product;
                created++;
            }
            else
            {
                updated++;
            }

            // On a product already there, an empty cell keeps what it had: a file with fewer
            // columns filled in must not erase the rest.
            product.Title = title;
            if (code is not null) product.Code = code;
            product.Description = Cell.Text(row.Get("Description")) ?? (isNew ? null : product.Description);
            product.Unit = Cell.Text(row.Get("Unité")) ?? (isNew ? null : product.Unit);
            product.Barcode = Cell.Text(row.Get("Code-barres")) ?? (isNew ? null : product.Barcode);
            product.TracksInventory = Cell.Flag(row.Get("Suivi d'inventaire"), fallback: isNew || product.TracksInventory);
            product.MinimumQuantity = Cell.Amount(row.Get("Quantité minimum")) ?? (isNew ? null : product.MinimumQuantity);
            product.MaximumQuantity = Cell.Amount(row.Get("Quantité maximum")) ?? (isNew ? null : product.MaximumQuantity);
            product.PurchasePrice = Cell.Amount(row.Get("Prix d'achat")) ?? (isNew ? null : product.PurchasePrice);
            product.MarginPercent = Cell.Amount(row.Get("Marge %")) ?? (isNew ? null : product.MarginPercent);
            product.SellingPrice = Cell.Amount(row.Get("Prix de vente")) ?? (isNew ? null : product.SellingPrice);
            product.InstallationMinutes = Cell.Count(row.Get("Minutes d'installation")) ?? (isNew ? null : product.InstallationMinutes);
            product.IsPublic = Cell.Flag(row.Get("Public"), fallback: !isNew && product.IsPublic);
            product.Note = Cell.Text(row.Get("Note")) ?? (isNew ? null : product.Note);
            product.UpdatedAt = DateTimeOffset.UtcNow;

            if (Cell.Text(row.Get("Image (URL)")) is { } imageUrl)
            {
                if (Uri.TryCreate(imageUrl, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https")
                    images.Add(new PendingImage(product, uri, row.LineNumber));
                else
                    problems.Add($"{Main}, ligne {row.LineNumber} : « {imageUrl} » n'est pas une adresse d'image (https://…).");
            }

            // An older sheet without the two columns leaves the variants as they are.
            if (row.Get("Parent") is not null) product.IsParent = Cell.Flag(row.Get("Parent"));
            if (Cell.Text(row.Get("Variante de")) is { } parentKey) parentLinks.Add((product, parentKey, row.LineNumber));

            // A parent holds no stock of its own: its variants do.
            if (product.IsParent) product.TracksInventory = false;

            if (Cell.Text(row.Get("Catégorie")) is { } categoryName)
            {
                var category = Category(categoryName);
                product.Category = category;
                product.CategoryId = category.Id;

                if (Cell.Text(row.Get("Sous-catégorie")) is { } subName)
                {
                    var sub = SubCategory(category, subName);
                    product.SubCategory = sub;
                    product.SubCategoryId = sub.Id;
                }
                else
                {
                    product.SubCategory = null;
                    product.SubCategoryId = null;
                }
            }

            // The quantity on hand is deliberately not importable: it is moved by stock entries,
            // which are what a count or a delivery leaves behind. Typing over it in a spreadsheet
            // would make the number disagree with the history that explains it.
        }

        foreach (var (variant, parentKey, line) in parentLinks)
        {
            var key = WorkbookService.Normalise(parentKey);
            var parent = byCode.GetValueOrDefault(key) ?? byTitle.GetValueOrDefault(key);
            if (parent is null)
            {
                problems.Add($"{Main}, ligne {line} : aucun produit « {parentKey} » pour en faire le parent.");
                continue;
            }
            if (parent == variant || !parent.IsParent || variant.IsParent)
            {
                problems.Add($"{Main}, ligne {line} : « {parentKey} » doit être un produit parent (colonne Parent à oui), et une variante ne peut pas être parent elle-même.");
                continue;
            }
            variant.ParentProduct = parent;
            variant.ParentProductId = parent.Id;
        }

        await ImportSuppliersAsync(db, tenantId, sheets, byCode, byTitle, problems, ct);

        await db.SaveChangesAsync(ct);
        return new ImportReport(created, updated, skipped, problems) { Images = images };
    }

    private static async Task ImportSuppliersAsync(
        VextaDbContext db, Guid tenantId, IReadOnlyDictionary<string, IReadOnlyList<WorkbookRow>> sheets,
        Dictionary<string, Product> byCode, Dictionary<string, Product> byTitle, List<string> problems, CancellationToken ct)
    {
        var rows = ClientWorkbook.Rows(sheets, SupplierProducts).ToList();
        if (rows.Count == 0) return;

        var suppliers = await db.Suppliers.ToListAsync(ct);
        var byName = suppliers.GroupBy(s => WorkbookService.Normalise(s.Name)).ToDictionary(g => g.Key, g => g.First());
        var links = await db.ProductSuppliers.ToListAsync(ct);

        foreach (var row in rows)
        {
            var code = Cell.Text(row.Get("Code produit"));
            var title = Cell.Text(row.Get("Produit"));
            var supplierName = Cell.Text(row.Get("Fournisseur"));
            var product = code is not null
                ? byCode.GetValueOrDefault(WorkbookService.Normalise(code))
                : title is not null ? byTitle.GetValueOrDefault(WorkbookService.Normalise(title)) : null;
            if (product is null || supplierName is null)
            {
                problems.Add($"{SupplierProducts}, ligne {row.LineNumber} : il faut un produit connu (code ou titre) et un fournisseur.");
                continue;
            }

            if (!byName.TryGetValue(WorkbookService.Normalise(supplierName), out var supplier))
            {
                supplier = new Supplier { TenantId = tenantId, Name = supplierName };
                db.Suppliers.Add(supplier);
                byName[WorkbookService.Normalise(supplierName)] = supplier;
            }

            var link = links.FirstOrDefault(l => l.ProductId == product.Id && l.SupplierId == supplier.Id);
            if (link is null)
            {
                link = new ProductSupplier { TenantId = tenantId, ProductId = product.Id, SupplierId = supplier.Id };
                db.ProductSuppliers.Add(link);
                links.Add(link);
            }

            link.SupplierCode = Cell.Text(row.Get("Code fournisseur")) ?? link.SupplierCode;
            link.Cost = Cell.Amount(row.Get("Prix fournisseur")) ?? link.Cost;
            link.LeadTimeDays = Cell.Count(row.Get("Délai (jours)")) ?? link.LeadTimeDays;
            link.Note = Cell.Text(row.Get("Note")) ?? link.Note;
            if (row.Get("Principal") is not null)
            {
                link.IsPreferred = Cell.Flag(row.Get("Principal"));
                // One usual supplier per product.
                if (link.IsPreferred)
                    foreach (var other in links.Where(l => l.ProductId == product.Id && l != link)) other.IsPreferred = false;
            }
            link.UpdatedAt = DateTimeOffset.UtcNow;
        }
    }
}
