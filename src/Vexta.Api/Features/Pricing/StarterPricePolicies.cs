using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.PricePolicies;

/// <summary>
/// The price policies a new company starts with, so Paramètres › Marge et prix is not empty:
/// « Base » by cost bands, one flat margin per 5 % from 5 to 50 %, and « Fiche détails produit »
/// (the product's own price). None is the default — choosing it is left to the company.
/// Does not save.
/// </summary>
public static class StarterPricePolicies
{
    /// <summary>The bands of « Base », on the purchase price: (from, to, margin %).</summary>
    private static readonly (decimal From, decimal To, decimal Margin)[] BaseTiers =
    [
        (0m, 5m, 50m),
        (5.01m, 10m, 45m),
        (10.01m, 50m, 40m),
        (50.01m, 100m, 35m),
        (100.01m, 1000m, 30m),
        (1000.01m, 5000m, 25m),
        (5000.01m, 10000m, 20m),
    ];

    public static void Add(VextaDbContext db, Guid tenantId)
    {
        var basePolicy = new PricePolicy
        {
            TenantId = tenantId,
            Name = "Base",
            Kind = PricePolicyKind.Paliers,
            // A cost above the last band (10 000 $) keeps the last band's margin.
            MarginPercent = 20m,
            Description = "La marge baisse à mesure que le coûtant monte : 50 % jusqu'à 5 $, 20 % de 5 000 $ à 10 000 $.",
        };
        foreach (var (from, to, margin) in BaseTiers)
        {
            basePolicy.Tiers.Add(new PricePolicyTier
            {
                TenantId = tenantId,
                PricePolicyId = basePolicy.Id,
                FromAmount = from,
                ToAmount = to,
                MarginPercent = margin,
            });
        }
        db.PricePolicies.Add(basePolicy);

        for (var margin = 5; margin <= 50; margin += 5)
        {
            db.PricePolicies.Add(new PricePolicy
            {
                TenantId = tenantId,
                Name = $"Marge {margin} %",
                Kind = PricePolicyKind.Marge,
                MarginPercent = margin,
            });
        }

        db.PricePolicies.Add(new PricePolicy
        {
            TenantId = tenantId,
            Name = "Fiche détails produit",
            Kind = PricePolicyKind.Produit,
            Description = "Le prix vendant inscrit sur la fiche de chaque produit.",
        });
    }
}
