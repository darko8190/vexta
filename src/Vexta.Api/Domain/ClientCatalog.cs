namespace Vexta.Api.Domain;

/// <summary>Which of the company's products a client's catalogue holds.</summary>
public enum ClientCatalogMode
{
    /// <summary>Every product the company sells.</summary>
    Tous = 0,
    /// <summary>Only the products picked one by one.</summary>
    Selection = 1,
    /// <summary>Every product of the chosen categories.</summary>
    Categories = 2
}

/// <summary>
/// The products a company opens to one client, at the client's own prices: a discount off the
/// selling price, set once for the whole list and then product by product where it differs.
///
/// One per client. Shown to the client — in their personal space, or under the company in their
/// own Fournisseurs when the client is itself a company on Vexta — only while it is enabled.
/// </summary>
public class ClientCatalog
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public Guid ClientId { get; set; }
    public Client? Client { get; set; }

    /// <summary>Off: the list is kept but the client sees nothing.</summary>
    public bool IsEnabled { get; set; }

    public ClientCatalogMode Mode { get; set; } = ClientCatalogMode.Tous;

    /// <summary>The categories, for <see cref="ClientCatalogMode.Categories"/>.</summary>
    public List<Guid> CategoryIds { get; set; } = [];

    /// <summary>
    /// The discount a product gets when it joins the list, in percent off its selling price.
    /// Changing it can be carried to the products already on the list — see the controller.
    /// </summary>
    public decimal DefaultDiscountPercent { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>One product on a client's catalogue, with the discount this client gets on it.</summary>
public class ClientCatalogItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public Guid ClientId { get; set; }
    public Client? Client { get; set; }

    public Guid ProductId { get; set; }
    public Product? Product { get; set; }

    /// <summary>Percent off the product's selling price. Negative is a surcharge.</summary>
    public decimal DiscountPercent { get; set; }

    /// <summary>What this client pays: the selling price less the discount, to the cent.</summary>
    public static decimal? PriceFor(decimal? sellingPrice, decimal discountPercent) =>
        sellingPrice is { } price ? Math.Round(price * (1 - discountPercent / 100m), 2, MidpointRounding.AwayFromZero) : null;
}
