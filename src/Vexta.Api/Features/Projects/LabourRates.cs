using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Projects;

/// <summary>
/// What an hour is charged and what it costs, when the company prices its labour by
/// classification rather than at one fixed rate: the step of the employee's wage on that date.
/// </summary>
public static class LabourRates
{
    /// <summary>
    /// The selling rate of the employee's classification step, or null when the company uses a
    /// fixed rate, the employee has no step, or the step has no selling rate. Null lets the
    /// caller fall back to the fixed rate.
    /// </summary>
    public static async Task<decimal?> ClassificationRateAsync(
        VextaDbContext db, Guid tenantId, Guid? employeeId, DateOnly date, CancellationToken ct)
    {
        if (employeeId is not { } id) return null;
        var mode = await db.BillingSettings.AsNoTracking()
            .Where(b => b.TenantId == tenantId)
            .Select(b => (HourlyRateMode?)b.HourlyRateMode)
            .FirstOrDefaultAsync(ct);
        if (mode != HourlyRateMode.Classement) return null;

        // The wage in force that day; a step only counts when that wage is one.
        return await StepOf(db, id, date)
            .Select(w => w.ClassificationStep == null ? null : w.ClassificationStep.Selling)
            .FirstOrDefaultAsync(ct);
    }

    /// <summary>The cost of an hour for each employee, from their step; for the project's costs.</summary>
    public static async Task<Dictionary<Guid, decimal>> ClassificationCostsAsync(
        VextaDbContext db, IReadOnlyCollection<Guid> employeeIds, DateOnly date, CancellationToken ct)
    {
        var rows = await db.EmployeeWages.AsNoTracking()
            .Where(w => employeeIds.Contains(w.EmployeeId) && w.EffectiveOn <= date)
            .OrderByDescending(w => w.EffectiveOn).ThenByDescending(w => w.CreatedAt)
            .Select(w => new { w.EmployeeId, Cost = w.ClassificationStep == null ? null : w.ClassificationStep.Cost })
            .ToListAsync(ct);
        return rows.GroupBy(r => r.EmployeeId)
            .Where(g => g.First().Cost != null)
            .ToDictionary(g => g.Key, g => g.First().Cost!.Value);
    }

    private static IQueryable<EmployeeWage> StepOf(VextaDbContext db, Guid employeeId, DateOnly date) =>
        db.EmployeeWages.AsNoTracking()
            .Where(w => w.EmployeeId == employeeId && w.EffectiveOn <= date)
            .OrderByDescending(w => w.EffectiveOn).ThenByDescending(w => w.CreatedAt);
}
