using Vexta.Api.Domain;

namespace Vexta.Api.Features.Orders;

/// <summary>How an order may reach the customer: the company's page, narrowed by each product.</summary>
public static class OrderFulfillments
{
    public static List<OrderFulfillment> Of(PublicPage page)
    {
        var list = new List<OrderFulfillment>();
        if (page.OrderPickup) list.Add(OrderFulfillment.Ramassage);
        if (page.OrderLocalDelivery) list.Add(OrderFulfillment.Livraison);
        if (page.OrderShipping) list.Add(OrderFulfillment.Expedition);
        // Nothing ticked is a page saved before the choice existed: pickup, as orders always were.
        return list.Count == 0 ? [OrderFulfillment.Ramassage] : list;
    }

    /// <summary>Whether one product allows a way; null on the product (and its parent) follows the company.</summary>
    public static bool Allows(OrderFulfillment way, Product product, Product? parent) => way switch
    {
        OrderFulfillment.Ramassage => product.AllowsPickup ?? parent?.AllowsPickup ?? true,
        OrderFulfillment.Livraison => product.AllowsLocalDelivery ?? parent?.AllowsLocalDelivery ?? true,
        OrderFulfillment.Expedition => product.AllowsShipping ?? parent?.AllowsShipping ?? true,
        _ => false
    };

    public static string Label(OrderFulfillment way) => way switch
    {
        OrderFulfillment.Ramassage => "ramassage en magasin",
        OrderFulfillment.Livraison => "livraison locale",
        OrderFulfillment.Expedition => "expédition",
        _ => ""
    };
}
