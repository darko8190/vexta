"use client";

import { useState } from "react";
import { ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AddToBasketButton, productAllows } from "@/components/public/basket-panel";
import { variantLabel } from "@/components/public/catalog";
import { RatingLine } from "@/components/public/stars";
import { orderFulfillmentLabels, type PublicCompany, type PublicProduct } from "@/lib/types";
import { cn } from "@/lib/utils";

const money = new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD" });

/**
 * A product's own page on the company's site: every photograph, the price, the choice of variant
 * and the basket on the right; what it is, in a table, underneath.
 */
export function ProductDetail({
  company,
  product,
  initialVariantId,
}: {
  company: PublicCompany;
  product: PublicProduct;
  /** Opened from an order line that named a variant: that variant, already chosen. */
  initialVariantId?: string | null;
}) {
  const [shown, setShown] = useState(0);
  const [variantId, setVariantId] = useState<string | null>(initialVariantId ?? null);
  const variant = product.variants.find((candidate) => candidate.id === variantId) ?? null;
  const image = product.images[shown] ?? product.images[0] ?? null;
  const unit = variant?.unit ?? product.unit;

  // The ways it reaches the customer: what the company offers, less what this product refuses.
  const ways = (company.fulfillments && company.fulfillments.length > 0 ? company.fulfillments : [])
    .filter((way) => productAllows(product, way))
    .map((way) => orderFulfillmentLabels[way]);

  const category = product.subCategoryName ? `${product.categoryName} › ${product.subCategoryName}` : product.categoryName;

  const details: [string, string | null | undefined][] = [
    ["Code", product.code],
    ["Unité de vente", unit],
    ["Catégorie", product.categoryName],
    ["Sous-catégorie", product.subCategoryName],
    ["Options offertes", product.variants.length > 0 ? String(product.variants.length) : null],
    ["Vendu par", company.name],
    ["Réception", company.acceptsOrders && ways.length > 0 ? ways.join(", ") : null],
  ];

  return (
    <div className="space-y-10">
      <div className="grid gap-8 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        {/* The photographs: one large in a fixed square frame, the others beneath it. */}
        <div>
          <div className="relative aspect-square overflow-hidden rounded-xl border border-border bg-muted/30">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image.url} alt={image.name ?? product.title} className="absolute inset-0 size-full object-contain" />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-muted-foreground" aria-hidden="true">
                <ImageIcon className="size-10" />
              </div>
            )}
          </div>
          {product.images.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {product.images.map((candidate, index) => (
                <button
                  key={candidate.url}
                  type="button"
                  onClick={() => setShown(index)}
                  aria-label={candidate.name ?? `Photo ${index + 1}`}
                  aria-pressed={index === shown}
                  className={cn(
                    "size-16 overflow-hidden rounded-md border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    index === shown ? "border-primary" : "border-border",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={candidate.url} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* What it is, what it costs, and the basket. */}
        <div className="min-w-0">
          {category && <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{category}</p>}
          <h1 className="mt-1 text-2xl font-semibold text-foreground sm:text-3xl">{product.title}</h1>
          {product.code && (
            <p className="mt-1 text-sm text-muted-foreground">
              Code : <span className="font-mono text-foreground">{product.code}</span>
            </p>
          )}
          {product.reviewCount ? (
            <a href="#avis" className="mt-2 inline-flex rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <RatingLine rating={product.rating} count={product.reviewCount} />
            </a>
          ) : (
            <a href="#avis" className="mt-2 inline-block text-sm text-muted-foreground hover:underline">
              Aucun avis pour l&apos;instant
            </a>
          )}

          <div className="mt-5 border-t border-border pt-5">
            {product.variants.length > 0 ? (
              <>
                <p className="text-sm font-medium text-foreground">Choisissez</p>
                <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Choix">
                  {product.variants.map((candidate) => (
                    <Button
                      key={candidate.id}
                      type="button"
                      role="radio"
                      aria-checked={candidate.id === variantId}
                      variant={candidate.id === variantId ? "default" : "outline"}
                      size="sm"
                      onClick={() => setVariantId(candidate.id)}
                    >
                      {variantLabel(product.title, candidate.title)}
                      {candidate.sellingPrice !== null && (
                        <span className="tabular-nums opacity-80">· {money.format(candidate.sellingPrice)}</span>
                      )}
                    </Button>
                  ))}
                </div>

                {variant ? (
                  <>
                    <p className="mt-4 text-2xl font-semibold tabular-nums text-foreground">
                      {variant.sellingPrice !== null ? money.format(variant.sellingPrice) : "Prix sur demande"}
                      {variant.unit && <span className="text-sm font-normal text-muted-foreground"> / {variant.unit}</span>}
                    </p>
                    {company.acceptsOrders && (
                      <AddToBasketButton
                        slug={company.slug}
                        product={{
                          id: variant.id,
                          title: variant.title.toLocaleLowerCase("fr").startsWith(product.title.toLocaleLowerCase("fr"))
                            ? variant.title
                            : `${product.title} — ${variant.title}`,
                          unit: variant.unit,
                          sellingPrice: variant.sellingPrice,
                        }}
                      />
                    )}
                  </>
                ) : (
                  <p className="mt-4 text-sm text-muted-foreground">
                    {product.sellingPrice !== null && (
                      <span className="mr-1 text-lg font-semibold tabular-nums text-foreground">
                        À partir de {money.format(product.sellingPrice)}
                      </span>
                    )}
                    Choisissez une option pour voir son prix.
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="text-2xl font-semibold tabular-nums text-foreground">
                  {product.sellingPrice !== null ? money.format(product.sellingPrice) : "Prix sur demande"}
                  {product.unit && <span className="text-sm font-normal text-muted-foreground"> / {product.unit}</span>}
                </p>
                {company.acceptsOrders && (
                  <AddToBasketButton
                    slug={company.slug}
                    product={{ id: product.id, title: product.title, unit: product.unit, sellingPrice: product.sellingPrice }}
                  />
                )}
              </>
            )}
          </div>

        </div>
      </div>

      {product.description && (
        <section aria-labelledby="description-titre">
          <h2 id="description-titre" className="text-xl font-semibold text-foreground">
            Description
          </h2>
          <p className="mt-3 max-w-prose whitespace-pre-line text-sm leading-relaxed text-foreground">{product.description}</p>
        </section>
      )}

      <section aria-labelledby="details-titre">
        <h2 id="details-titre" className="text-xl font-semibold text-foreground">
          Détails du produit
        </h2>
        <dl className="mt-3 max-w-2xl divide-y divide-border overflow-hidden rounded-lg border border-border">
          {details
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="grid grid-cols-[10rem_minmax(0,1fr)] gap-4 px-4 py-2.5 text-sm odd:bg-muted/30">
                <dt className="font-medium text-muted-foreground">{label}</dt>
                <dd className="text-foreground">{value}</dd>
              </div>
            ))}
        </dl>
      </section>
    </div>
  );
}
