using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Auth;

/// <summary>
/// A company role's rights, view by view: « Clients » may be created and changed but not
/// deleted, « Facturation » only read. The sign-in carries Chargé de projet as soon as a role
/// has one right anywhere, so this is what narrows that down to the views and actions ticked.
///
/// Only what is reserved to the managers is narrowed. What every employee may do — hours, notes,
/// expenses and materials on their own work orders — stays open whatever the role says, so a
/// role can never take away less than the built-in Employé has.
/// </summary>
public class ViewRightsFilter(VextaDbContext db, ICurrentUserService currentUser) : IAsyncActionFilter
{
    public const string Create = "creer";
    public const string Edit = "modifier";
    public const string Delete = "supprimer";
    public static readonly string[] Actions = [Create, Edit, Delete];

    /// <summary>The first segment after /api/, to the menu view its records belong to.</summary>
    private static readonly Dictionary<string, string> ViewOf = new(StringComparer.OrdinalIgnoreCase)
    {
        ["clients"] = "/clients",
        ["types-actifs"] = "/clients",
        ["projects"] = "/projets",
        ["project-categories"] = "/projets",
        ["parametres-projets"] = "/projets",
        ["assemblages"] = "/projets",
        ["soumissions"] = "/soumissions",
        ["modeles-soumission"] = "/soumissions",
        ["invoices"] = "/factures",
        ["paiements"] = "/factures",
        ["credits"] = "/factures",
        ["remboursements"] = "/factures",
        ["frais-automatiques"] = "/factures",
        ["depenses"] = "/achats",
        ["expense-types"] = "/achats",
        ["fournisseurs"] = "/approvisionnement",
        ["commandes"] = "/approvisionnement",
        ["receptions"] = "/approvisionnement",
        ["products"] = "/inventaire",
        ["product-categories"] = "/inventaire",
        ["price-policies"] = "/inventaire",
        ["entrepots"] = "/inventaire",
        ["equipements"] = "/equipements",
        ["commandes-en-ligne"] = "/commandes",
        ["formulaires"] = "/outils",
        ["horodateurs"] = "/temps",
        ["journees"] = "/temps",
        ["horaire"] = "/taches-horaire",
        ["taches"] = "/taches-horaire",
        ["rapports"] = "/rapports",
        ["hr"] = "/ressources-humaines",
        ["rh"] = "/ressources-humaines",
        ["candidats"] = "/ressources-humaines",
        ["candidatures"] = "/ressources-humaines",
        ["offres-emplois"] = "/ressources-humaines",
        ["conges"] = "/ressources-humaines",
    };

    /// <summary>The workbooks of import-export, by their entity.</summary>
    private static readonly Dictionary<string, string> ImportViewOf = new(StringComparer.OrdinalIgnoreCase)
    {
        ["clients"] = "/clients",
        ["fournisseurs"] = "/approvisionnement",
        ["produits"] = "/inventaire",
    };

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var request = context.HttpContext.Request;
        if (HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) || HttpMethods.IsOptions(request.Method)
            || currentUser.Role != UserRole.ProjectManager
            || currentUser.IsImpersonating
            || !ManagersOnly(context)
            || Need(request.Method, request.Path) is not { } need)
        {
            await next();
            return;
        }

        var rights = await RightsAsync(context.HttpContext.RequestAborted);
        if (rights is null || rights.Contains($"{need.View}:{need.Action}"))
        {
            await next();
            return;
        }

        var verb = need.Action switch { Create => "créer", Delete => "supprimer", _ => "modifier" };
        context.Result = new ObjectResult(new { message = $"Votre rôle ne permet pas de {verb} dans cette section." })
        {
            StatusCode = StatusCodes.Status403Forbidden,
        };
    }

    /// <summary>
    /// The rights of the signed-in person's company role, or null when they have none — a plain
    /// Chargé de projet, who keeps every right.
    /// </summary>
    private async Task<HashSet<string>?> RightsAsync(CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return null;
        var rights = await db.Employees.AsNoTracking()
            .Where(e => e.UserId == userId && e.TenantRole != null)
            .Select(e => e.TenantRole!.Rights)
            .FirstOrDefaultAsync(ct);
        return rights is null ? null : rights.ToHashSet();
    }

    /// <summary>Whether the built-in Employé is kept out of this action: only those are narrowed.</summary>
    private static bool ManagersOnly(ActionExecutingContext context) =>
        context.ActionDescriptor.EndpointMetadata
            .OfType<IAuthorizeData>()
            .Any(data => data.Roles is { } roles
                && !roles.Split(',').Contains(nameof(UserRole.TenantUser), StringComparer.Ordinal));

    /// <summary>
    /// The view and the action a write asks for. A POST on a list creates; one deeper (send,
    /// convert, add a line) changes the record; a DELETE removes the record itself only when it
    /// names it, and is a change otherwise (a line, a file).
    /// </summary>
    public static (string View, string Action)? Need(string method, PathString path)
    {
        var parts = (path.Value ?? "").Trim('/').Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 2 || !parts[0].Equals("api", StringComparison.OrdinalIgnoreCase)) return null;

        if (parts[1].Equals("import-export", StringComparison.OrdinalIgnoreCase))
        {
            return parts.Length > 2 && ImportViewOf.TryGetValue(parts[2], out var importView)
                ? (importView, Create)
                : null;
        }

        if (!ViewOf.TryGetValue(parts[1], out var view)) return null;

        // api/clients is the list, api/clients/{id} the record; anything after is a part of it.
        var depth = parts.Length - 2;
        if (HttpMethods.IsPost(method)) return (view, depth == 0 ? Create : Edit);
        if (HttpMethods.IsDelete(method)) return (view, depth == 1 ? Delete : Edit);
        return (view, Edit);
    }
}
