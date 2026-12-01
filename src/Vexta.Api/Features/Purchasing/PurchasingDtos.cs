using Vexta.Api.Common;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Purchasing;

// ---- Fournisseurs ----

public record SupplierDto(
    Guid Id,
    string Name,
    string? ContactName,
    string? Email,
    string? Phone,
    string? Website,
    string? AccountNumber,
    string? Line1,
    string? City,
    string? Province,
    string? PostalCode,
    string? Country,
    string? Notes,
    bool IsActive,
    /// <summary>
    /// True once this supplier turned out to be a company on Vexta. Deliberately a flag and not
    /// the other tenant's id: the screen needs to say so, and nothing here needs to address it.
    /// </summary>
    bool IsOnVexta,
    DateTimeOffset? LinkedAt,
    /// <summary>When an invitation to join Vexta was last sent, so it is not sent twice a day.</summary>
    DateTimeOffset? InvitationSentAt,
    /// <summary>How many orders have been placed with them, open or not.</summary>
    int OrderCount,
    /// <summary>Orders placed but not fully received. The number somebody is chasing.</summary>
    int OpenOrderCount,
    string? ContactFirstName = null,
    string? ContactLastName = null);

public record SaveSupplierRequest(
    string Name,
    string? ContactName,
    string? Email,
    string? Phone,
    string? Website,
    string? AccountNumber,
    string? Line1,
    string? City,
    string? Province,
    string? PostalCode,
    string? Country,
    string? Notes,
    bool IsActive,
    /// <summary>The contact's name in two. Sent, they make <see cref="ContactName"/>.</summary>
    string? ContactFirstName = null,
    string? ContactLastName = null);

/// <summary>
/// A company already on Vexta, offered while a supplier is being added.
///
/// Only what a company already publishes about itself: its name, where it is and how to reach
/// it. A company appears here only if it has published its public page, so everything in this
/// shape is already readable by anyone on the internet at /e/{slug}.
/// </summary>
public record SupplierDirectoryEntryDto(
    string Name,
    string? Email,
    string? Phone,
    string? Line1,
    string? City,
    string? Province,
    string? PostalCode,
    string? Country,
    /// <summary>Where its public page is, so the person adding it can go and look.</summary>
    string Slug);

// ---- Commandes ----

public record PurchaseOrderLineDto(
    Guid Id,
    Guid? ProductId,
    string Description,
    string? Unit,
    decimal Quantity,
    decimal UnitCost,
    decimal Total,
    /// <summary>Added up from every delivery against this line.</summary>
    decimal QuantityReceived,
    int SortOrder);

public record PurchaseOrderDto(
    Guid Id,
    int Number,
    Guid SupplierId,
    string SupplierName,
    Guid? ProjectId,
    int? ProjectNumber,
    string? ProjectDescription,
    PurchaseOrderStatus Status,
    DateOnly OrderedOn,
    DateOnly? ExpectedOn,
    string? Reference,
    string? Note,
    /// <summary>Before tax. What the supplier's invoice should come to.</summary>
    decimal Total,
    int LineCount,
    int ReceiptCount,
    DateTimeOffset CreatedAt,
    DateOnly? DesiredOn = null,
    Guid? ClientId = null,
    string? ClientName = null,
    Guid? ResponsibleEmployeeId = null,
    string? ResponsibleName = null,
    DeliveryPlace DeliveryPlace = DeliveryPlace.SiegeSocial,
    Guid? DeliveryWarehouseId = null,
    string? DeliveryLine1 = null,
    string? DeliveryCity = null,
    string? DeliveryProvince = null,
    string? DeliveryPostalCode = null,
    string? DeliveryCountry = null,
    string? DeliveryNote = null,
    decimal? ExpectedSubtotal = null,
    int InvoiceCount = 0);

public record PurchaseOrderDetailDto(PurchaseOrderDto Order, IReadOnlyList<PurchaseOrderLineDto> Lines);

public record SavePurchaseOrderLineRequest(
    /// <summary>Null for a line being added. An id that is not on the order is refused.</summary>
    Guid? Id,
    Guid? ProductId,
    string Description,
    string? Unit,
    decimal Quantity,
    decimal UnitCost);

/// <param name="Lines">
/// The whole set every time: what is sent replaces what the order had. Omitted leaves the lines
/// alone, which is what the status-only saves do.
/// </param>
public record SavePurchaseOrderRequest(
    Guid SupplierId,
    Guid? ProjectId,
    DateOnly? OrderedOn,
    DateOnly? ExpectedOn,
    string? Reference,
    string? Note,
    IReadOnlyList<SavePurchaseOrderLineRequest>? Lines,
    DateOnly? DesiredOn = null,
    Guid? ClientId = null,
    Guid? ResponsibleEmployeeId = null,
    DeliveryPlace DeliveryPlace = DeliveryPlace.SiegeSocial,
    Guid? DeliveryWarehouseId = null,
    string? DeliveryLine1 = null,
    string? DeliveryCity = null,
    string? DeliveryProvince = null,
    string? DeliveryPostalCode = null,
    string? DeliveryCountry = null,
    string? DeliveryNote = null,
    decimal? ExpectedSubtotal = null);

/// <summary>The address a delivery place stands for, to fill the order's address fields with.</summary>
public record DeliveryAddressDto(string? Line1, string? City, string? Province, string? PostalCode, string? Country);

/// <summary>Sending or cancelling. Received is never set by hand — deliveries decide it.</summary>
public record SetPurchaseOrderStatusRequest(PurchaseOrderStatus Status);

// ---- Réceptions ----

public record GoodsReceiptLineDto(
    Guid Id,
    Guid PurchaseOrderLineId,
    string Description,
    string? Unit,
    decimal Quantity);

public record GoodsReceiptDto(
    Guid Id,
    Guid PurchaseOrderId,
    int OrderNumber,
    Guid SupplierId,
    string SupplierName,
    DateOnly ReceivedOn,
    string? SlipNumber,
    string? Note,
    int LineCount,
    DateTimeOffset CreatedAt);

public record GoodsReceiptDetailDto(GoodsReceiptDto Receipt, IReadOnlyList<GoodsReceiptLineDto> Lines);

public record SaveGoodsReceiptLineRequest(Guid PurchaseOrderLineId, decimal Quantity);

public record SaveGoodsReceiptRequest(
    Guid PurchaseOrderId,
    DateOnly? ReceivedOn,
    string? SlipNumber,
    string? Note,
    IReadOnlyList<SaveGoodsReceiptLineRequest> Lines);

/// <summary>
/// What is still owed on an order, line by line. Read before writing a delivery so the form
/// opens with what is actually outstanding rather than with the quantities first ordered.
/// </summary>
public record OutstandingLineDto(
    Guid PurchaseOrderLineId,
    string Description,
    string? Unit,
    decimal Ordered,
    decimal Received,
    decimal Outstanding);

/// <summary>One of the company's products as this supplier sells it.</summary>
public record SupplierProductDto(
    Guid ProductId, string Title, string? Code, string? Unit,
    string? SupplierCode, decimal? Cost, int? LeadTimeDays, bool IsPreferred);
