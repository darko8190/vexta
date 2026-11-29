using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Common;

/// <summary>
/// Whose personal space is being read. Normally the person signed in; for a super admin who
/// entered somebody's personal space, that person — so the CV, orders, quotes, invoices,
/// companies and assets shown are theirs. Read only: a super admin looks, the person writes.
/// </summary>
public static class PersonalViewer
{
    public const string ReadOnlyMessage = "Lecture seule : vous consultez l'espace personnel de cette personne.";

    /// <summary>The user whose personal data a read should return, or null.</summary>
    public static async Task<Guid?> UserIdAsync(VextaDbContext db, ICurrentUserService currentUser, CancellationToken ct)
    {
        if (!currentUser.IsImpersonating || currentUser.TenantId is not { } tenantId) return currentUser.UserId;

        var isPersonal = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
            .AnyAsync(t => t.Id == tenantId && t.Kind == TenantKind.Personal, ct);
        if (!isPersonal) return currentUser.UserId;

        return await db.TenantMemberships.IgnoreQueryFilters().AsNoTracking()
            .Where(m => m.TenantId == tenantId && m.Role != UserRole.Client)
            .OrderBy(m => m.Role == UserRole.TenantAdmin ? 0 : 1)
            .Select(m => (Guid?)m.UserId)
            .FirstOrDefaultAsync(ct);
    }

    /// <summary>True while a super admin is looking at somebody else's space.</summary>
    public static bool IsReadOnly(ICurrentUserService currentUser) => currentUser.IsImpersonating;
}
