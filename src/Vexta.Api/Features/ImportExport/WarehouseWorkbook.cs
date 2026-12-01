using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.ImportExport;

/// <summary>
/// Entrepôts. The name is the key. The place is one of the company's addresses, named as it is
/// in Ressources humaines › Lieux; the stock itself is counted in the app, not typed here.
/// </summary>
public class WarehouseWorkbook : IEntityWorkbook
{
    public string Slug => "entrepots";
    public string FileName => "entrepots";

    private const string Main = "Entrepôts";

    private static readonly string[] Columns = ["Nom", "Code", "Lieu", "Notes", "Par défaut", "Actif"];

    public IReadOnlyList<WorkbookSheet> Template() =>
    [
        new(Main, Columns,
            [["Entrepôt principal", "ENT-1", "Siège social", "", "oui", "oui"]],
            "Une ligne par entrepôt. Le nom sert de clé. Lieu : le nom d'une adresse de l'entreprise (Ressources humaines › Lieux), ou vide."),
    ];

    public async Task<IReadOnlyList<WorkbookSheet>> ExportAsync(VextaDbContext db, Guid tenantId, CancellationToken ct)
    {
        var items = await db.Warehouses.AsNoTracking().Include(w => w.CompanyLocation).OrderBy(w => w.Name).ToListAsync(ct);
        var rows = items.Select(w => (IReadOnlyList<string?>)
        [
            w.Name, w.Code, w.CompanyLocation?.Label, w.Notes, Cell.Yes(w.IsDefault), Cell.Yes(w.IsActive),
        ]).ToList();
        return [new(Main, Columns, rows)];
    }

    public async Task<ImportReport> ImportAsync(
        VextaDbContext db, Guid tenantId, IReadOnlyDictionary<string, IReadOnlyList<WorkbookRow>> sheets, CancellationToken ct)
    {
        var problems = new List<string>();
        int created = 0, updated = 0, skipped = 0;

        var existing = await db.Warehouses.ToListAsync(ct);
        var byName = existing.GroupBy(w => WorkbookService.Normalise(w.Name)).ToDictionary(g => g.Key, g => g.First());
        var locations = (await db.CompanyLocations.AsNoTracking().ToListAsync(ct))
            .GroupBy(l => WorkbookService.Normalise(l.Label)).ToDictionary(g => g.Key, g => g.First().Id);
        Warehouse? defaultOne = null;

        foreach (var row in ClientWorkbook.Rows(sheets, Main))
        {
            var name = Cell.Text(row.Get("Nom"));
            if (name is null)
            {
                problems.Add($"{Main}, ligne {row.LineNumber} : le nom est obligatoire.");
                skipped++;
                continue;
            }

            var key = WorkbookService.Normalise(name);
            if (!byName.TryGetValue(key, out var warehouse))
            {
                warehouse = new Warehouse { TenantId = tenantId, Name = name };
                db.Warehouses.Add(warehouse);
                byName[key] = warehouse;
                created++;
            }
            else
            {
                updated++;
            }

            warehouse.Name = name;
            warehouse.Code = Cell.Text(row.Get("Code"));
            warehouse.Notes = Cell.Text(row.Get("Notes"));
            warehouse.IsActive = Cell.Flag(row.Get("Actif"), fallback: true);

            if (Cell.Text(row.Get("Lieu")) is { } place)
            {
                if (locations.TryGetValue(WorkbookService.Normalise(place), out var locationId))
                    warehouse.CompanyLocationId = locationId;
                else
                    problems.Add($"{Main}, ligne {row.LineNumber} : le lieu « {place} » n'existe pas ; l'entrepôt est gardé sans lieu.");
            }
            else
            {
                warehouse.CompanyLocationId = null;
            }

            if (Cell.Flag(row.Get("Par défaut"))) defaultOne = warehouse;
            warehouse.UpdatedAt = DateTimeOffset.UtcNow;
        }

        // One default at most: the last row that asked for it wins.
        if (defaultOne is not null)
        {
            foreach (var warehouse in byName.Values) warehouse.IsDefault = warehouse == defaultOne;
        }

        await db.SaveChangesAsync(ct);
        return new ImportReport(created, updated, skipped, problems);
    }
}
