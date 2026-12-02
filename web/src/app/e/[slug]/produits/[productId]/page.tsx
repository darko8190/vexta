import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandTheme } from "@/components/layout/brand-theme";
import { BasketPanel } from "@/components/public/basket-panel";
import { ProductDetail } from "@/components/public/product-detail";
import { ProductReviews } from "@/components/public/product-reviews";
import { PublicBackLink } from "@/components/public/public-back-link";
import { PublicAccountBar } from "@/components/public/public-account-bar";
import { loadCompany } from "@/lib/public-company";
import { styleTokensFor } from "@/lib/public-page-style";
import type { PublicCompany } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The product a link names, and the variant when it named one of its choices. */
function find(company: PublicCompany, productId: string) {
  for (const product of company.products) {
    if (product.id === productId) return { product, variantId: null };
    const variant = product.variants.find((item) => item.id === productId);
    if (variant) return { product, variantId: variant.id };
  }
  return null;
}

export async function generateMetadata({ params }: PageProps<"/e/[slug]/produits/[productId]">): Promise<Metadata> {
  const { slug, productId } = await params;
  const company = await loadCompany(slug);
  const found = company ? find(company, productId) : null;
  if (!company || !found) return { title: "Produit introuvable" };

  const title = `${found.product.title} — ${company.name}`;
  const description = found.product.description?.trim().slice(0, 200) || `${found.product.title}, chez ${company.name}.`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      ...(found.product.imageUrl ? { images: [{ url: found.product.imageUrl }] } : {}),
    },
  };
}

function PageFallback() {
  return (
    <div className="min-h-screen bg-background">
      <div className="h-1.5 w-full bg-border" aria-hidden="true" />
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 md:grid-cols-2">
        <div className="aspect-square animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
        <div className="space-y-3">
          <div className="h-8 w-2/3 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          <div className="h-5 w-1/3 animate-pulse rounded bg-muted motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}

/** A product's own page on its company's site, with its reviews. */
export default function PublicProductPage({ params }: PageProps<"/e/[slug]/produits/[productId]">) {
  return (
    <Suspense fallback={<PageFallback />}>
      <ProductPageContent params={params} />
    </Suspense>
  );
}

async function ProductPageContent({ params }: Pick<PageProps<"/e/[slug]/produits/[productId]">, "params">) {
  const { slug, productId } = await params;
  const company = await loadCompany(slug);
  const found = company ? find(company, productId) : null;
  if (!company || !found) notFound();

  const s = styleTokensFor(company.style);
  const product = found.product;

  return (
    <>
      <BrandTheme color={company.brandColor} />

      <div className="min-h-screen bg-background">
        <div className={s.accentBar} aria-hidden="true" />

        <div className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
          <div className={cn(s.container, "flex items-center justify-between gap-2 py-2")}>
            <div className="flex min-w-0 items-center gap-1">
              {/* Back in history (Magasiner, the directory, the catalogue), not a new entry: a link
                  to the company page here made the browser's back button loop between the two. */}
              <PublicBackLink fallback={`/e/${encodeURIComponent(company.slug)}?vue=produits`} signedInOnly={false} />
              <Link
                href={`/e/${encodeURIComponent(company.slug)}?vue=produits`}
                className="min-w-0 truncate rounded-md px-2 py-1.5 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {company.name}
              </Link>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <PublicAccountBar slug={company.slug} />
              {company.acceptsOrders && (
                <BasketPanel
                  slug={company.slug}
                  companyName={company.name}
                  fulfillments={company.fulfillments}
                  products={company.products}
                />
              )}
            </div>
          </div>
        </div>

        <main className={cn(s.container, "max-w-6xl space-y-12 py-8 sm:py-12")}>
          <ProductDetail company={company} product={product} initialVariantId={found.variantId} />
          <div className="border-t border-border pt-10">
            <ProductReviews
              slug={company.slug}
              productId={product.id}
              productTitle={product.title}
              returnPath={`/e/${company.slug}/produits/${product.id}`}
            />
          </div>
        </main>
      </div>
    </>
  );
}
