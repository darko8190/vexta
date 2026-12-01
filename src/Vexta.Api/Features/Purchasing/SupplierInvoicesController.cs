using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Purchasing;

public record SupplierInvoiceDto(
    Guid Id,
    Guid SupplierId,
    string SupplierName,
    Guid? PurchaseOrderId,
    int? OrderNumber,
    string Number,
    DateOnly InvoicedOn,
    DateOnly? DueOn,
    decimal Subtotal,
    decimal Taxes,
    decimal Total,
    DateOnly? PaidOn,
    Guid? MediaAssetId,
    string? FileName,
    string? Note,
    DateTimeOffset CreatedAt);

/// <param name="PurchaseOrderId">The order it bills. Its supplier then wins over <paramref name="SupplierId"/>.</param>
public record SaveSupplierInvoiceRequest(
    Guid SupplierId,
    Guid? PurchaseOrderId,
    string Number,
    DateOnly? InvoicedOn,
    DateOnly? DueOn,
    decimal Subtotal,
    decimal Taxes,
    DateOnly? PaidOn,
    Guid? MediaAssetId,
    string? Note);

/// <summary>
/// The bills received from suppliers: what the company owes them, kept with the order each one
/// is for, and whether it has been paid. Read from a supplier's file and from an order's.
/// </summary>
[ApiController]
[Route("api/factures-fournisseurs")]
[StaffOnly]
[Authorize(Roles = Roles.Staff)]
[RequireActiveSubscription]
public class SupplierInvoicesController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    /// <param name="fournisseur">Only this supplier's bills.</param>
    /// <param name="commande">Only the bills for this order.</param>
    [HttpGet]
    public async Task<ActionResult<List<SupplierInvoiceDto>>> List(
        [FromQuery] Guid? fournisseur, [FromQuery] Guid? commande, CancellationToken ct)
    {
        return Ok(await db.SupplierInvoices.AsNoTracking()
            .Where(i => fournisseur == null || i.SupplierId == fournisseur)
            .Where(i => commande == null || i.PurchaseOrderId == commande)
            .OrderByDescending(i => i.InvoicedOn).ThenByDescending(i => i.CreatedAt)
            .Select(Projection())
            .ToListAsync(ct));
    }

    [HttpPost]
    [Authorize(Roles = Roles.Managers)]
    [RequireBusinessTenant]
    public async Task<ActionResult<SupplierInvoiceDto>> Create(SaveSupplierInvoiceRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        var (supplierId, error) = await ValidateAsync(request, ct);
        if (error is not null) return BadRequest(new { message = error });

        var invoice = new SupplierInvoice
        {
            TenantId = tenantId,
            SupplierId = supplierId,
            Number = request.Number.Trim()
        };
        Apply(invoice, request);
        db.SupplierInvoices.Add(invoice);
        await db.SaveChangesAsync(ct);
        return Ok(await DtoAsync(invoice.Id, ct));
    }

    [HttpPut("{id:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<SupplierInvoiceDto>> Update(Guid id, SaveSupplierInvoiceRequest request, CancellationToken ct)
    {
        var invoice = await db.SupplierInvoices.FirstOrDefaultAsync(i => i.Id == id, ct);
        if (invoice is null) return NotFound();
        var (supplierId, error) = await ValidateAsync(request, ct);
        if (error is not null) return BadRequest(new { message = error });

        invoice.SupplierId = supplierId;
        invoice.Number = request.Number.Trim();
        Apply(invoice, request);
        invoice.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(await DtoAsync(id, ct));
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var invoice = await db.SupplierInvoices.FirstOrDefaultAsync(i => i.Id == id, ct);
        if (invoice is null) return NotFound();
        db.SupplierInvoices.Remove(invoice);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static void Apply(SupplierInvoice invoice, SaveSupplierInvoiceRequest r)
    {
        invoice.PurchaseOrderId = r.PurchaseOrderId;
        invoice.InvoicedOn = r.InvoicedOn ?? BusinessDay.Today;
        invoice.DueOn = r.DueOn;
        invoice.Subtotal = r.Subtotal;
        invoice.Taxes = r.Taxes;
        invoice.PaidOn = r.PaidOn;
        invoice.MediaAssetId = r.MediaAssetId;
        invoice.Note = string.IsNullOrWhiteSpace(r.Note) ? null : r.Note.Trim();
    }

    /// <summary>The supplier the bill is from — the order's, when it is for one — or why it cannot be saved.</summary>
    private async Task<(Guid SupplierId, string? Error)> ValidateAsync(SaveSupplierInvoiceRequest r, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(r.Number)) return (Guid.Empty, "Le numéro de la facture est obligatoire.");
        if (r.Number.Trim().Length > 60) return (Guid.Empty, "Le numéro de la facture est trop long.");
        if (r.Subtotal < 0 || r.Taxes < 0) return (Guid.Empty, "Un montant ne peut pas être négatif.");
        if (r.Note is { Length: > 2000 }) return (Guid.Empty, "La note est trop longue.");
        if (r.MediaAssetId is { } assetId && !await db.MediaAssets.AnyAsync(m => m.Id == assetId, ct))
            return (Guid.Empty, "Le fichier joint n'existe plus.");

        var supplierId = r.SupplierId;
        if (r.PurchaseOrderId is { } orderId)
        {
            var orderSupplier = await db.PurchaseOrders.Where(o => o.Id == orderId)
                .Select(o => (Guid?)o.SupplierId).FirstOrDefaultAsync(ct);
            if (orderSupplier is null) return (Guid.Empty, "Cette commande n'existe plus.");
            supplierId = orderSupplier.Value;
        }
        if (!await db.Suppliers.AnyAsync(s => s.Id == supplierId, ct))
            return (Guid.Empty, "Choisissez le fournisseur qui a envoyé la facture.");
        return (supplierId, null);
    }

    private async Task<SupplierInvoiceDto> DtoAsync(Guid id, CancellationToken ct) =>
        await db.SupplierInvoices.AsNoTracking().Where(i => i.Id == id).Select(Projection()).FirstAsync(ct);

    private static System.Linq.Expressions.Expression<Func<SupplierInvoice, SupplierInvoiceDto>> Projection() =>
        i => new SupplierInvoiceDto(
            i.Id,
            i.SupplierId,
            i.Supplier!.Name,
            i.PurchaseOrderId,
            i.PurchaseOrder != null ? (int?)i.PurchaseOrder.Number : null,
            i.Number,
            i.InvoicedOn,
            i.DueOn,
            i.Subtotal,
            i.Taxes,
            i.Subtotal + i.Taxes,
            i.PaidOn,
            i.MediaAssetId,
            i.MediaAsset != null ? i.MediaAsset.FileName : null,
            i.Note,
            i.CreatedAt);
}
