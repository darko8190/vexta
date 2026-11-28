namespace Vexta.Api.Domain;

/// <summary>
/// A place the company keeps stock: the shop, the back lot, the truck. A product says which one
/// it is kept in and on which shelf, so somebody sent to fetch it knows where to go.
///
/// The quantity stays on the product: one count per product, read the same everywhere. The
/// warehouse is where to find it, not a second ledger that could disagree with the first.
/// </summary>
public class Warehouse
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public required string Name { get; set; }

    /// <summary>A short code for labels and lists: « ENT-1 », « CAMION-2 ».</summary>
    public string? Code { get; set; }

    /// <summary>Where it is, from the company's own addresses. SetNull: losing an address keeps the warehouse.</summary>
    public Guid? CompanyLocationId { get; set; }
    public CompanyLocation? CompanyLocation { get; set; }

    public string? Notes { get; set; }

    /// <summary>Where a new product is kept unless somebody says otherwise.</summary>
    public bool IsDefault { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
