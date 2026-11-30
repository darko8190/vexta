using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Dashboard;

public record DashboardWidgetDto(Guid Id, string Kind, string? Title, JsonElement Settings, string Size, int SortOrder);

public record SaveDashboardWidgetRequest(string Kind, string? Title, JsonElement? Settings, string? Size);

public record ReorderDashboardWidgetsRequest(List<Guid> Ids);

/// <summary>One tile of the whole board as saved from the edit mode. A known id keeps its row.</summary>
public record DispositionItem(Guid? Id, string Kind, string? Title, JsonElement? Settings, string? Size);

public record SaveDispositionRequest(List<DispositionItem> Items);

/// <summary>
/// The tiles each person adds to their own dashboard, in the space they are in. A figure or a
/// chart reads its numbers from the dashboard's own endpoints; this only keeps the choices.
/// </summary>
[ApiController]
[Authorize]
[Route("api/widgets")]
public class DashboardWidgetsController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    // "Bloc" is one of the dashboard's own sections (settings.block), kept as a row so it can be
    // moved, resized or hidden like the rest. A hidden one stays, with settings.hidden, so a
    // board somebody emptied is not taken for one never arranged.
    private static readonly string[] Kinds = ["Statistique", "Graphique", "Image", "Note", "Liens", "Tableau", "Bloc"];
    private static readonly string[] Sizes = ["Petit", "Moyen", "Large", "Grand"];
    private const int MaxWidgets = 48;
    private const string ImpersonatingMessage = "Les widgets se gèrent depuis le compte de la personne, pas en la consultant.";

    [HttpGet]
    public async Task<ActionResult<List<DashboardWidgetDto>>> List(CancellationToken ct)
    {
        if (Owner() is not { } owner) return Forbid();
        var rows = await db.DashboardWidgets.AsNoTracking()
            .Where(w => w.TenantId == owner.TenantId && w.UserId == owner.UserId)
            .OrderBy(w => w.SortOrder).ThenBy(w => w.CreatedAt)
            .ToListAsync(ct);
        return Ok(rows.Select(ToDto).ToList());
    }

    [HttpPost]
    public async Task<ActionResult<DashboardWidgetDto>> Create(SaveDashboardWidgetRequest request, CancellationToken ct)
    {
        if (Owner() is not { } owner) return Forbid();
        if (currentUser.IsImpersonating) return BadRequest(new { message = ImpersonatingMessage });
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });

        var existing = await db.DashboardWidgets
            .Where(w => w.TenantId == owner.TenantId && w.UserId == owner.UserId)
            .Select(w => w.SortOrder).ToListAsync(ct);
        if (existing.Count >= MaxWidgets) return BadRequest(new { message = $"{MaxWidgets} widgets au maximum." });

        var widget = new DashboardWidget
        {
            TenantId = owner.TenantId,
            UserId = owner.UserId,
            Kind = request.Kind,
            SortOrder = existing.Count == 0 ? 0 : existing.Max() + 1
        };
        Apply(widget, request);
        db.DashboardWidgets.Add(widget);
        await db.SaveChangesAsync(ct);
        return Ok(ToDto(widget));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<DashboardWidgetDto>> Update(Guid id, SaveDashboardWidgetRequest request, CancellationToken ct)
    {
        if (Owner() is not { } owner) return Forbid();
        if (currentUser.IsImpersonating) return BadRequest(new { message = ImpersonatingMessage });
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });

        var widget = await db.DashboardWidgets
            .FirstOrDefaultAsync(w => w.Id == id && w.TenantId == owner.TenantId && w.UserId == owner.UserId, ct);
        if (widget is null) return NotFound();

        widget.Kind = request.Kind;
        Apply(widget, request);
        widget.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(ToDto(widget));
    }

    [HttpPut("ordre")]
    public async Task<IActionResult> Reorder(ReorderDashboardWidgetsRequest request, CancellationToken ct)
    {
        if (Owner() is not { } owner) return Forbid();
        if (currentUser.IsImpersonating) return BadRequest(new { message = ImpersonatingMessage });

        var widgets = await db.DashboardWidgets
            .Where(w => w.TenantId == owner.TenantId && w.UserId == owner.UserId)
            .ToListAsync(ct);
        var order = request.Ids ?? [];
        foreach (var widget in widgets)
        {
            var at = order.IndexOf(widget.Id);
            widget.SortOrder = at < 0 ? order.Count + widget.SortOrder : at;
        }
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// The whole board in one save, from the edit mode: what is listed is kept in that order,
    /// what is not is removed. One request so a board is never half rearranged.
    /// </summary>
    [HttpPut("disposition")]
    public async Task<ActionResult<List<DashboardWidgetDto>>> SaveDisposition(SaveDispositionRequest request, CancellationToken ct)
    {
        if (Owner() is not { } owner) return Forbid();
        if (currentUser.IsImpersonating) return BadRequest(new { message = ImpersonatingMessage });

        var items = request.Items ?? [];
        if (items.Count > MaxWidgets) return BadRequest(new { message = $"{MaxWidgets} widgets au maximum." });
        foreach (var item in items)
        {
            if (Problem(new SaveDashboardWidgetRequest(item.Kind, item.Title, item.Settings, item.Size)) is { } problem)
            {
                return BadRequest(new { message = problem });
            }
        }

        var rows = await db.DashboardWidgets
            .Where(w => w.TenantId == owner.TenantId && w.UserId == owner.UserId)
            .ToListAsync(ct);
        var byId = rows.ToDictionary(w => w.Id);
        var kept = new HashSet<Guid>();

        var order = 0;
        foreach (var item in items)
        {
            DashboardWidget widget;
            if (item.Id is { } id && byId.TryGetValue(id, out var found) && kept.Add(id))
            {
                widget = found;
                widget.UpdatedAt = DateTimeOffset.UtcNow;
            }
            else
            {
                widget = new DashboardWidget { TenantId = owner.TenantId, UserId = owner.UserId, Kind = item.Kind };
                db.DashboardWidgets.Add(widget);
            }

            widget.Kind = item.Kind;
            Apply(widget, new SaveDashboardWidgetRequest(item.Kind, item.Title, item.Settings, item.Size));
            widget.SortOrder = order++;
        }

        db.DashboardWidgets.RemoveRange(rows.Where(w => !kept.Contains(w.Id)));
        await db.SaveChangesAsync(ct);
        return await List(ct);
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        if (Owner() is not { } owner) return Forbid();
        if (currentUser.IsImpersonating) return BadRequest(new { message = ImpersonatingMessage });

        var widget = await db.DashboardWidgets
            .FirstOrDefaultAsync(w => w.Id == id && w.TenantId == owner.TenantId && w.UserId == owner.UserId, ct);
        if (widget is null) return NotFound();
        db.DashboardWidgets.Remove(widget);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private (Guid TenantId, Guid UserId)? Owner() =>
        currentUser.TenantId is { } tenantId && currentUser.UserId is { } userId ? (tenantId, userId) : null;

    private static string? Problem(SaveDashboardWidgetRequest request)
    {
        if (!Kinds.Contains(request.Kind)) return "Ce type de widget n'existe pas.";
        if (request.Size is { } size && !Sizes.Contains(size)) return "Cette taille n'existe pas.";
        if (request.Title is { Length: > 120 }) return "Le titre est limité à 120 caractères.";
        if (request.Settings is { } settings)
        {
            if (settings.ValueKind != JsonValueKind.Object) return "Les réglages du widget sont illisibles.";
            if (settings.GetRawText().Length > 8000) return "Ce widget contient trop de texte.";
        }
        return null;
    }

    private static void Apply(DashboardWidget widget, SaveDashboardWidgetRequest request)
    {
        widget.Title = string.IsNullOrWhiteSpace(request.Title) ? null : request.Title.Trim();
        widget.Settings = request.Settings is { } settings ? settings.GetRawText() : "{}";
        widget.Size = request.Size ?? "Moyen";
    }

    private static DashboardWidgetDto ToDto(DashboardWidget w)
    {
        JsonElement settings;
        try { settings = JsonDocument.Parse(w.Settings).RootElement.Clone(); }
        catch (JsonException) { settings = JsonDocument.Parse("{}").RootElement.Clone(); }
        return new DashboardWidgetDto(w.Id, w.Kind, w.Title, settings, w.Size, w.SortOrder);
    }
}
