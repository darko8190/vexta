using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.ImportExport;

/// <summary>
/// Assemblages: a kit sold as one line, and what goes into it. Two sheets — the assemblies, and
/// their components tied back by the assembly's name. An assembly named in the components sheet
/// has its whole list replaced by what the sheet says.
/// </summary>
public class AssemblyWorkbook : IEntityWorkbook
{
    public string Slug => "assemblages";
    public string FileName => "assemblages";

    private const string Main = "Assemblages";
    private const string Items = "Composantes";

    private static readonly string[] MainColumns = ["Numéro", "Nom", "Description"];
    private static readonly string[] ItemColumns =
        ["Assemblage", "Code produit", "Description", "Unité", "Quantité", "Prix coûtant", "Prix de vente"];

    public IReadOnlyList<WorkbookSheet> Template() =>
    [
        new(Main, MainColumns,
            [["", "Mur 2x6 au pied linéaire", "Montants, lisses et isolant pour un pied de mur"]],
            "Une ligne par assemblage. Laissez le numéro vide pour un nouveau ; un numéro ou un nom déjà présent met l'assemblage à jour."),
        new(Items, ItemColumns,
            [["Mur 2x6 au pied linéaire", "BOIS-2X6-8", "2x6x8 épinette", "ch", "1,5", "6,20", "9,95"]],
            "Une ligne par composante. « Assemblage » reprend le nom de la première feuille. Le code produit relie la composante à l'inventaire ; sans code, la description suffit."),
    ];

    public async Task<IReadOnlyList<WorkbookSheet>> ExportAsync(VextaDbContext db, Guid tenantId, CancellationToken ct)
    {
        var items = await db.Assemblies.AsNoTracking()
            .Include(a => a.Items.OrderBy(i => i.SortOrder)).ThenInclude(i => i.Product)
            .OrderBy(a => a.Number)
            .ToListAsync(ct);

        var main = items.Select(a => (IReadOnlyList<string?>)[a.Number.ToString(), a.Name, a.Description]).ToList();
        var lines = items.SelectMany(a => a.Items.Select(i => (IReadOnlyList<string?>)
        [
            a.Name, i.Product?.Code, i.Description, i.Unit, Cell.Money(i.Quantity), Cell.Money(i.PurchasePrice), Cell.Money(i.UnitPrice),
        ])).ToList();

        return [new(Main, MainColumns, main), new(Items, ItemColumns, lines)];
    }

    public async Task<ImportReport> ImportAsync(
        VextaDbContext db, Guid tenantId, IReadOnlyDictionary<string, IReadOnlyList<WorkbookRow>> sheets, CancellationToken ct)
    {
        var problems = new List<string>();
        int created = 0, updated = 0, skipped = 0;

        var existing = await db.Assemblies.Include(a => a.Items).ToListAsync(ct);
        var byNumber = existing.ToDictionary(a => a.Number);
        var byName = existing.GroupBy(a => WorkbookService.Normalise(a.Name)).ToDictionary(g => g.Key, g => g.First());
        var next = (await db.Assemblies.IgnoreQueryFilters().Where(a => a.TenantId == tenantId)
            .MaxAsync(a => (int?)a.Number, ct) ?? 0) + 1;

        foreach (var row in ClientWorkbook.Rows(sheets, Main))
        {
            var name = Cell.Text(row.Get("Nom"));
            if (name is null)
            {
                problems.Add($"{Main}, ligne {row.LineNumber} : le nom est obligatoire.");
                skipped++;
                continue;
            }

            Assembly? assembly = null;
            if (Cell.Count(row.Get("Numéro")) is { } number) byNumber.TryGetValue(number, out assembly);
            assembly ??= byName.GetValueOrDefault(WorkbookService.Normalise(name));

            if (assembly is null)
            {
                assembly = new Assembly { TenantId = tenantId, Number = next++, Name = name };
                db.Assemblies.Add(assembly);
                byNumber[assembly.Number] = assembly;
                created++;
            }
            else
            {
                updated++;
            }

            assembly.Name = name;
            assembly.Description = Cell.Text(row.Get("Description"));
            assembly.UpdatedAt = DateTimeOffset.UtcNow;
            byName[WorkbookService.Normalise(name)] = assembly;
        }

        var products = (await db.Products.AsNoTracking().Where(p => p.Code != null).Select(p => new { p.Id, p.Code }).ToListAsync(ct))
            .GroupBy(p => WorkbookService.Normalise(p.Code!)).ToDictionary(g => g.Key, g => g.First().Id);
        var replaced = new HashSet<Assembly>();

        foreach (var row in ClientWorkbook.Rows(sheets, Items))
        {
            var owner = Cell.Text(row.Get("Assemblage"));
            if (owner is null || !byName.TryGetValue(WorkbookService.Normalise(owner), out var assembly))
            {
                problems.Add($"{Items}, ligne {row.LineNumber} : l'assemblage « {owner} » n'est pas dans la feuille {Main} ni dans l'application.");
                continue;
            }

            var code = Cell.Text(row.Get("Code produit"));
            Guid? productId = code is not null && products.TryGetValue(WorkbookService.Normalise(code), out var found) ? found : null;
            if (code is not null && productId is null)
                problems.Add($"{Items}, ligne {row.LineNumber} : aucun produit n'a le code « {code} » ; la composante est gardée sans lien.");

            var description = Cell.Text(row.Get("Description")) ?? code;
            if (description is null)
            {
                problems.Add($"{Items}, ligne {row.LineNumber} : la description ou le code produit est obligatoire.");
                continue;
            }

            // The first component named for an assembly clears its old list: the sheet is the list.
            if (replaced.Add(assembly))
            {
                db.AssemblyItems.RemoveRange(assembly.Items);
                assembly.Items.Clear();
            }

            var item = new AssemblyItem
            {
                AssemblyId = assembly.Id,
                ProductId = productId,
                Description = description,
                Unit = Cell.Text(row.Get("Unité")),
                Quantity = Cell.Amount(row.Get("Quantité")) ?? 1m,
                PurchasePrice = Cell.Amount(row.Get("Prix coûtant")),
                UnitPrice = Cell.Amount(row.Get("Prix de vente")) ?? 0m,
                SortOrder = assembly.Items.Count,
            };
            db.AssemblyItems.Add(item);
            assembly.Items.Add(item);
        }

        await db.SaveChangesAsync(ct);
        return new ImportReport(created, updated, skipped, problems);
    }
}
