"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BookOpen, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { PageHeader } from "@/components/layout/page-header";
import { api } from "@/lib/api";
import type { OrderFulfillment } from "@/lib/types";
import { CatalogPriceList, type ClientPrice } from "@/components/catalog/catalog-price-list";

interface CatalogSummary {
  tenantId: string;
  companyName: string;
  slug: string;
  canOrder: boolean;
  productCount: number;
}


interface Catalog {
  tenantId: string;
  companyName: string;
  slug: string;
  canOrder: boolean;
  items: ClientPrice[];
  fulfillments?: OrderFulfillment[] | null;
}

/**
 * The catalogues companies opened to me: their products at my prices, and an order straight
 * from the list when the company takes orders.
 */
export default function MyCatalogsPage() {
  const [openTenant, setOpenTenant] = useState<string | null>(null);
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["mon-espace", "catalogues"],
    queryFn: () => api.get<CatalogSummary[]>("mon-espace/catalogues"),
  });

  if (openTenant) return <CatalogView tenantId={openTenant} onBack={() => setOpenTenant(null)} />;

  return (
    <div>
      <PageHeader
        title="Mes catalogues"
        description="Les produits que des entreprises vous offrent, à vos prix."
      />
      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : isError || !data ? (
        <LoadErrorState
          error={error}
          title="Catalogues indisponibles"
          fallback="Vos catalogues n'ont pas pu être chargés."
          onRetry={() => refetch()}
        />
      ) : data.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Aucun catalogue"
          description="Quand une entreprise dont vous êtes client vous ouvre ses produits avec vos prix, ils apparaissent ici."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((catalog) => (
            <li key={catalog.tenantId}>
              <button
                type="button"
                onClick={() => setOpenTenant(catalog.tenantId)}
                className="flex w-full items-start justify-between gap-2 rounded-lg border border-border bg-card p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <div className="min-w-0">
                  <span className="block truncate font-medium text-foreground">{catalog.companyName}</span>
                  <span className="text-sm text-muted-foreground">
                    {catalog.productCount} produit{catalog.productCount > 1 ? "s" : ""}
                  </span>
                  {catalog.canOrder && (
                    <Badge variant="secondary" className="mt-2">
                      Commande en ligne
                    </Badge>
                  )}
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CatalogView({ tenantId, onBack }: { tenantId: string; onBack: () => void }) {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["mon-espace", "catalogues", tenantId],
    queryFn: () => api.get<Catalog>(`mon-espace/catalogues/${tenantId}`),
  });

  return (
    <div>
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Mes catalogues
      </button>
      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : isError || !data ? (
        <LoadErrorState
          error={error}
          title="Catalogue indisponible"
          fallback="Ce catalogue n'a pas pu être chargé."
          onRetry={() => refetch()}
        />
      ) : (
        <>
          <PageHeader
            title={data.companyName}
            description={
              data.canOrder
                ? "Vos prix. Indiquez les quantités et passez la commande."
                : "Vos prix. Cette entreprise ne prend pas de commandes en ligne : appelez-la ou écrivez-lui."
            }
          />
          <CatalogPriceList items={data.items} slug={data.canOrder ? data.slug : null} fulfillments={data.fulfillments} />
        </>
      )}
    </div>
  );
}
