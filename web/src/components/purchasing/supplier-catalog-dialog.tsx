"use client";

import { useQuery } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { CatalogPriceList, type ClientPrice } from "@/components/catalog/catalog-price-list";
import { api } from "@/lib/api";
import type { Supplier } from "@/lib/types";

interface SupplierCatalog {
  isOnVexta: boolean;
  companyName: string | null;
  items: ClientPrice[];
}

/**
 * The products a supplier on Vexta opened to this company, at the prices this company pays.
 * Read-only here: buying from a supplier is a purchase order, written in Commandes.
 */
export function SupplierCatalogDialog({ supplier, onClose }: { supplier: Supplier; onClose: () => void }) {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["fournisseurs", supplier.id, "catalogue"],
    queryFn: () => api.get<SupplierCatalog>(`fournisseurs/${supplier.id}/catalogue`),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Catalogue de {supplier.name}</DialogTitle>
          <DialogDescription>Ses produits, aux prix que vous payez.</DialogDescription>
        </DialogHeader>
        <div className="px-4 pb-4">
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : isError || !data ? (
            <LoadErrorState
              error={error}
              title="Catalogue indisponible"
              fallback="Le catalogue n'a pas pu être chargé."
              onRetry={() => refetch()}
            />
          ) : !data.companyName ? (
            <EmptyState
              icon={BookOpen}
              title="Aucun catalogue pour vous"
              description="Ce fournisseur ne vous a pas encore ouvert ses produits. Il le fait depuis votre fiche client, chez lui."
            />
          ) : (
            <CatalogPriceList items={data.items} slug={null} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
