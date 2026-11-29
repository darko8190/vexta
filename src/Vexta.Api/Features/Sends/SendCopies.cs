using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;

namespace Vexta.Api.Features.Sends;

/// <summary>The employees a company copies by default on its invoices and quotes, as addresses.</summary>
public static class SendCopies
{
    public static async Task<List<string>> EmailsAsync(
        VextaDbContext db, Guid tenantId, IReadOnlyCollection<Guid>? employeeIds, CancellationToken ct)
    {
        if (employeeIds is null || employeeIds.Count == 0) return [];
        return await db.Employees.IgnoreQueryFilters().AsNoTracking()
            .Where(e => e.TenantId == tenantId && employeeIds.Contains(e.Id) && e.Email != "" && e.IsActive)
            .Select(e => e.Email)
            .Distinct()
            .ToListAsync(ct);
    }
}
