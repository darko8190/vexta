namespace Vexta.Api.Domain;

/// <summary>
/// Somebody the company buys from. A yard, a wholesaler, a rental shop.
///
/// Deliberately thin. What matters about a supplier is how to reach them and what has been
/// ordered from them, and a card with twenty empty fields on it is a card nobody fills in.
/// </summary>
public class Supplier : ISoftDeletable
{
    // ---- Corbeille ----
    public DateTimeOffset? DeletedAt { get; set; }
    public Guid? DeletedByUserId { get; set; }

    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public required string Name { get; set; }

    /// <summary>The person answering the phone there.</summary>
    public string? ContactName { get; set; }

    /// <summary>The contact's name in two. <see cref="ContactName"/> stays the whole name.</summary>
    public string? ContactFirstName { get; set; }
    public string? ContactLastName { get; set; }

    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Website { get; set; }

    /// <summary>The company's account number with them, as it appears on their invoices.</summary>
    public string? AccountNumber { get; set; }

    public string? Line1 { get; set; }
    public string? City { get; set; }
    public string? Province { get; set; }
    public string? PostalCode { get; set; }

    /// <summary>
    /// Nullable here while it is required on every other address in the application, because
    /// these rows predate the field: a supplier already on file has no country and the office
    /// cannot be made to stop and fill one in before it can correct a telephone number.
    /// </summary>
    public string? Country { get; set; }

    public string? Notes { get; set; }

    /// <summary>
    /// False hides them from the pickers without deleting them. A supplier who closed still has
    /// to appear on the orders that were placed with them.
    /// </summary>
    public bool IsActive { get; set; } = true;

    /// <summary>
    /// The company on Vexta this supplier turned out to be, once it signed up and was recognised
    /// by its address and its name. Null for the great majority, who are not on Vexta.
    ///
    /// SetNull if that company is deleted: the supplier is still who the company buys from, and
    /// losing the row would lose the orders hanging off it.
    /// </summary>
    public Guid? LinkedTenantId { get; set; }
    public Tenant? LinkedTenant { get; set; }

    /// <summary>When the link was made. Shown rather than inferred, so it can be explained.</summary>
    public DateTimeOffset? LinkedAt { get; set; }

    /// <summary>
    /// The normalised postal code and street line, which is what a company signing up is matched
    /// against. Stored rather than computed on the fly so the match is an indexed lookup instead
    /// of a scan of every supplier on the platform; written in the one place a supplier is saved.
    ///
    /// Null when the address is incomplete, which is every supplier created before an address was
    /// required. Those simply never match, which is the right answer: half an address is not
    /// enough to say two companies are the same.
    /// </summary>
    public string? AddressKey { get; set; }

    /// <summary>
    /// When an invitation to join Vexta was last emailed to them. Not an <c>IInvitable</c>: that
    /// interface grants somebody an account inside this company's space, and a supplier is not
    /// being given access to anything here -- they are being told the platform exists.
    /// </summary>
    public DateTimeOffset? InvitationSentAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<PurchaseOrder> Orders { get; set; } = [];
}

/// <summary>Where an order stands. Computed from the receipts for the two middle values.</summary>
public enum PurchaseOrderStatus
{
    /// <summary>Being written. Nothing has been sent and nothing is expected.</summary>
    Brouillon = 0,

    /// <summary>Placed with the supplier, nothing received yet.</summary>
    Envoyee = 1,

    /// <summary>Some of it arrived.</summary>
    PartiellementRecue = 2,

    /// <summary>Everything ordered has arrived.</summary>
    Recue = 3,

    Annulee = 4
}

/// <summary>
/// An order placed with a supplier.
///
/// The number is per company and max + 1, the same rule as a project: deleting one must not
/// hand its number to the next, because the number is what the supplier has written down too.
/// </summary>
public class PurchaseOrder
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public int Number { get; set; }

    public Guid SupplierId { get; set; }
    public Supplier? Supplier { get; set; }

    /// <summary>
    /// The job it was bought for, when it was bought for one. Null for stock: a pallet of
    /// screws going on the shelf belongs to nobody in particular.
    /// </summary>
    public Guid? ProjectId { get; set; }
    public Project? Project { get; set; }

    public PurchaseOrderStatus Status { get; set; } = PurchaseOrderStatus.Brouillon;

    public DateOnly OrderedOn { get; set; }

    /// <summary>What the supplier promised. Null when they would not say.</summary>
    public DateOnly? ExpectedOn { get; set; }

    /// <summary>Their quote or confirmation number.</summary>
    public string? Reference { get; set; }

    public string? Note { get; set; }

    /// <summary>When the company would like it delivered.</summary>
    public DateOnly? DesiredOn { get; set; }

    /// <summary>
    /// The customer it is for, when it is for one — a part ordered for somebody's car, a
    /// fixture for somebody's kitchen. Independent of the project: plenty is ordered for a
    /// customer before there is a job.
    /// </summary>
    public Guid? ClientId { get; set; }
    public Client? Client { get; set; }

    /// <summary>Who follows the order through: the employee the supplier calls back.</summary>
    public Guid? ResponsibleEmployeeId { get; set; }
    public Employee? ResponsibleEmployee { get; set; }

    /// <summary>
    /// Where it is to be delivered. The kind says where the address came from; the address
    /// itself is copied onto the order, so moving a warehouse does not rewrite where an order
    /// already went.
    /// </summary>
    public DeliveryPlace DeliveryPlace { get; set; } = DeliveryPlace.SiegeSocial;
    public Guid? DeliveryWarehouseId { get; set; }
    public Warehouse? DeliveryWarehouse { get; set; }
    public string? DeliveryLine1 { get; set; }
    public string? DeliveryCity { get; set; }
    public string? DeliveryProvince { get; set; }
    public string? DeliveryPostalCode { get; set; }
    public string? DeliveryCountry { get; set; }

    /// <summary>For the driver: the gate code, the door at the back.</summary>
    public string? DeliveryNote { get; set; }

    /// <summary>
    /// What the order should come to before taxes, as the supplier quoted it — known before the
    /// lines are, and checked against the invoice when it comes.
    /// </summary>
    public decimal? ExpectedSubtotal { get; set; }

    public Guid? CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<PurchaseOrderLine> Lines { get; set; } = [];
    public List<GoodsReceipt> Receipts { get; set; } = [];
    public List<SupplierInvoice> Invoices { get; set; } = [];
}

/// <summary>Where a purchase order is to be delivered.</summary>
public enum DeliveryPlace
{
    /// <summary>The company's main address.</summary>
    SiegeSocial = 0,
    /// <summary>One of the company's warehouses.</summary>
    Entrepot = 1,
    /// <summary>The job site of the order's project.</summary>
    Projet = 2,
    /// <summary>Anywhere else, typed in.</summary>
    Autre = 3
}

/// <summary>
/// A bill received from a supplier, kept with the order it is for when there is one: what the
/// company owes, and whether it has been paid. The PDF goes in the library.
/// </summary>
public class SupplierInvoice
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public Guid SupplierId { get; set; }
    public Supplier? Supplier { get; set; }

    /// <summary>The order it bills, when it bills one.</summary>
    public Guid? PurchaseOrderId { get; set; }
    public PurchaseOrder? PurchaseOrder { get; set; }

    /// <summary>The supplier's own invoice number.</summary>
    public required string Number { get; set; }
    public DateOnly InvoicedOn { get; set; }
    public DateOnly? DueOn { get; set; }

    public decimal Subtotal { get; set; }
    public decimal Taxes { get; set; }

    public DateOnly? PaidOn { get; set; }

    public Guid? MediaAssetId { get; set; }
    public MediaAsset? MediaAsset { get; set; }

    public string? Note { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// One thing ordered.
///
/// <see cref="ProductId"/> is optional because half of what gets ordered is not in the catalogue
/// and never will be — a specific beam, a delivery charge, a day of rental. The description is
/// what is required, and it is copied rather than read through the product so that renaming a
/// product later does not rewrite an order the supplier already filled.
/// </summary>
public class PurchaseOrderLine
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public Guid PurchaseOrderId { get; set; }
    public PurchaseOrder? PurchaseOrder { get; set; }

    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }

    public required string Description { get; set; }

    /// <summary>What it is counted in — "ch", "pi", "kg". Free text, like everywhere else.</summary>
    public string? Unit { get; set; }

    public decimal Quantity { get; set; }

    /// <summary>Before tax, per unit.</summary>
    public decimal UnitCost { get; set; }

    public int SortOrder { get; set; }

    public List<GoodsReceiptLine> ReceiptLines { get; set; } = [];

    public decimal Total => Quantity * UnitCost;
}

/// <summary>
/// A delivery against an order. Several per order: what was ordered rarely all turns up on the
/// same truck, and a single "received" flag cannot say that the beams came and the brackets
/// did not.
/// </summary>
public class GoodsReceipt
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public Guid PurchaseOrderId { get; set; }
    public PurchaseOrder? PurchaseOrder { get; set; }

    public DateOnly ReceivedOn { get; set; }

    /// <summary>Their packing slip number.</summary>
    public string? SlipNumber { get; set; }

    public string? Note { get; set; }

    public Guid? ReceivedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<GoodsReceiptLine> Lines { get; set; } = [];
}

/// <summary>How much of one ordered line arrived on one delivery.</summary>
public class GoodsReceiptLine
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public Guid GoodsReceiptId { get; set; }
    public GoodsReceipt? GoodsReceipt { get; set; }

    public Guid PurchaseOrderLineId { get; set; }
    public PurchaseOrderLine? PurchaseOrderLine { get; set; }

    /// <summary>
    /// Always positive, and allowed to overshoot what was ordered: suppliers send a full box
    /// rather than the eleven that were asked for, and refusing to record that would mean the
    /// shelf and the screen disagree from the first delivery.
    /// </summary>
    public decimal Quantity { get; set; }
}
