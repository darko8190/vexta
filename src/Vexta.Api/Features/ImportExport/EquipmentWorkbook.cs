using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.ImportExport;

/// <summary>
/// Équipements: the machines, tools and vehicles the company charges by the hour or the day.
/// The number is the key when it is given, then the name; a row with neither number nor name
/// matching is a new piece of equipment, numbered after the last one.
/// </summary>
public class EquipmentWorkbook : IEntityWorkbook
{
    public string Slug => "equipements";
    public string FileName => "equipements";

    private const string Main = "Équipements";

    private static readonly string[] Columns =
    [
        "Numéro", "Nom", "Description", "Numéro de série", "Unité", "Coût", "Prix", "État", "Loué", "Notes",
    ];

    private static readonly Dictionary<EquipmentUnit, string> Units = new()
    {
        [EquipmentUnit.Heure] = "heure",
        [EquipmentUnit.Jour] = "jour",
        [EquipmentUnit.Semaine] = "semaine",
        [EquipmentUnit.Unite] = "unité",
    };

    private static readonly Dictionary<EquipmentStatus, string> States = new()
    {
        [EquipmentStatus.Disponible] = "disponible",
        [EquipmentStatus.EnReparation] = "en réparation",
        [EquipmentStatus.HorsService] = "hors service",
    };

    public IReadOnlyList<WorkbookSheet> Template() =>
    [
        new(Main, Columns,
            [
                ["", "Mini-excavatrice", "Kubota KX040", "KX040-55821", "heure", "45", "95", "disponible", "non", ""],
            ],
            "Une ligne par équipement. Unité : heure, jour, semaine ou unité. État : disponible, en réparation ou hors service. Laissez le numéro vide pour un nouvel équipement ; un numéro ou un nom déjà présent met l'équipement à jour."),
    ];

    public async Task<IReadOnlyList<WorkbookSheet>> ExportAsync(VextaDbContext db, Guid tenantId, CancellationToken ct)
    {
        var items = await db.Equipment.AsNoTracking().OrderBy(e => e.Number).ToListAsync(ct);
        var rows = items.Select(e => (IReadOnlyList<string?>)
        [
            e.Number.ToString(), e.Name, e.Description, e.SerialNumber, Units[e.Unit],
            Cell.Money(e.CostRate), Cell.Money(e.SellingRate), States[e.Status], Cell.Yes(e.IsRented), e.Notes,
        ]).ToList();
        return [new(Main, Columns, rows)];
    }

    public async Task<ImportReport> ImportAsync(
        VextaDbContext db, Guid tenantId, IReadOnlyDictionary<string, IReadOnlyList<WorkbookRow>> sheets, CancellationToken ct)
    {
        var problems = new List<string>();
        int created = 0, updated = 0, skipped = 0;

        var existing = await db.Equipment.ToListAsync(ct);
        var byNumber = existing.ToDictionary(e => e.Number);
        var byName = existing.GroupBy(e => WorkbookService.Normalise(e.Name)).ToDictionary(g => g.Key, g => g.First());
        var next = (await db.Equipment.IgnoreQueryFilters().Where(e => e.TenantId == tenantId)
            .MaxAsync(e => (int?)e.Number, ct) ?? 0) + 1;

        foreach (var row in ClientWorkbook.Rows(sheets, Main))
        {
            var name = Cell.Text(row.Get("Nom"));
            if (name is null)
            {
                problems.Add($"{Main}, ligne {row.LineNumber} : le nom est obligatoire.");
                skipped++;
                continue;
            }

            Domain.Equipment? equipment = null;
            if (Cell.Count(row.Get("Numéro")) is { } number) byNumber.TryGetValue(number, out equipment);
            equipment ??= byName.GetValueOrDefault(WorkbookService.Normalise(name));

            if (equipment is null)
            {
                equipment = new Domain.Equipment { TenantId = tenantId, Number = next++, Name = name };
                db.Equipment.Add(equipment);
                byNumber[equipment.Number] = equipment;
                created++;
            }
            else
            {
                updated++;
            }

            equipment.Name = name;
            equipment.Description = Cell.Text(row.Get("Description"));
            equipment.SerialNumber = Cell.Text(row.Get("Numéro de série"));
            equipment.Unit = Pick(Units, row.Get("Unité"), EquipmentUnit.Heure);
            equipment.CostRate = Cell.Amount(row.Get("Coût"));
            equipment.SellingRate = Cell.Amount(row.Get("Prix"));
            equipment.Status = Pick(States, row.Get("État"), EquipmentStatus.Disponible);
            equipment.IsRented = Cell.Flag(row.Get("Loué"));
            equipment.Notes = Cell.Text(row.Get("Notes"));
            equipment.UpdatedAt = DateTimeOffset.UtcNow;
            byName[WorkbookService.Normalise(name)] = equipment;
        }

        await db.SaveChangesAsync(ct);
        return new ImportReport(created, updated, skipped, problems);
    }

    /// <summary>The value whose French word, or enum name, the cell holds.</summary>
    internal static T Pick<T>(Dictionary<T, string> words, string? cell, T fallback) where T : struct, Enum
    {
        if (string.IsNullOrWhiteSpace(cell)) return fallback;
        var wanted = WorkbookService.Normalise(cell);
        foreach (var (value, word) in words)
        {
            if (WorkbookService.Normalise(word) == wanted) return value;
        }
        return Cell.Enum(cell, fallback);
    }
}
