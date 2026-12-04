namespace Vexta.Api.Domain;

public class Address
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public Guid ClientId { get; set; }
    public Client? Client { get; set; }

    public AddressType Type { get; set; } = AddressType.Facturation;

    /// <summary>
    /// A kind of address the company named itself (Chantier, Entrepôt, Chalet). Set, the
    /// address is <see cref="AddressType.Autre"/> to the code and this name to the people.
    /// </summary>
    public Guid? CustomTypeId { get; set; }
    public AddressCustomType? CustomType { get; set; }
    public bool IsPrimary { get; set; }

    public required string Line1 { get; set; }
    public string? Line2 { get; set; }
    public required string City { get; set; }
    public string? Province { get; set; }
    public required string PostalCode { get; set; }
    public required string Country { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// A company's own kind of client address, beside the three every company has (Facturation,
/// Livraison, Siège social). Added from the address form's dropdown, like a kind of asset.
/// </summary>
public class AddressCustomType
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public required string Name { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<Address> Addresses { get; set; } = [];
}
