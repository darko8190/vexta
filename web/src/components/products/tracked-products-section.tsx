"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClickableRow } from "@/components/layout/clickable-row";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { PaginationBar } from "@/components/layout/pagination-bar";
import { SearchInput } from "@/components/layout/search-input";
import { SortableHead } from "@/components/layout/sortable-head";
import { formatProductNumber, quantity } from "@/components/products/product-format";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useProductsQuery } from "@/hooks/use-products";
import type { ProductRecord } from "@/lib/types";
import { byKeys, sortRows, type SortState } from "@/lib/table-sort";

function StockState({ product }: { product: ProductRecord }) {
  const { minimumQuantity: min, maximumQuantity: max, quantityAvailable: available, quantityOnHand: onHand } = product;
  if (min != null && available <= min) return <Badge variant="destructive">Sous le minimum</Badge>;
  if (max != null && onHand > max) return <Badge variant="outline">Au-dessus du maximum</Badge>;
  return <Badge variant="secondary">OK</Badge>;
}

const sortKeys = byKeys((product: ProductRecord) => ({
  numero: product.number,
  titre: product.title,
  main: product.quantityOnHand,
  reserve: product.quantityReserved,
  commande: product.quantityOnOrder,
  dispo: product.quantityAvailable,
}));

/** Every product whose stock is counted, with where it stands. Pressing a row opens the product. */
export function TrackedProductsSection() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortState | null>(null);
  const debounced = useDebouncedValue(search);
  const { data, isLoading, isError, isPlaceholderData, error, refetch } = useProductsQuery({
    page,
    search: debounced,
    variants: "inclure",
    tracked: true,
  });

  return (
    <div>
      <div className="mb-4">
        <h2 className="text-base font-semibold text-foreground">Suivis d&apos;inventaires</h2>
        <p className="text-sm text-muted-foreground">
          Les produits dont l&apos;inventaire est suivi : en main, réservé, en commande et disponible.
        </p>
      </div>

      <div className="mb-4">
        <SearchInput
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder="Titre, code, code à barres…"
        />
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : isError && (!data || isPlaceholderData) ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={debounced ? "Aucun produit trouvé" : "Aucun produit suivi"}
          description={
            debounced
              ? "Essayez une autre recherche."
              : "Cochez « Suivre l'inventaire » sur un produit pour qu'il paraisse ici."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableHead label="Numéro" sortKey="numero" sort={sort} onSort={setSort} className="w-24" />
                <SortableHead label="Titre" sortKey="titre" sort={sort} onSort={setSort} />
                <SortableHead label="En main" sortKey="main" sort={sort} onSort={setSort} className="hidden text-right md:table-cell" />
                <SortableHead label="Réservé" sortKey="reserve" sort={sort} onSort={setSort} className="hidden text-right lg:table-cell" />
                <SortableHead label="En commande" sortKey="commande" sort={sort} onSort={setSort} className="hidden text-right lg:table-cell" />
                <SortableHead label="Disponible" sortKey="dispo" sort={sort} onSort={setSort} className="text-right" />
                <TableHead className="hidden text-right md:table-cell">Min / Max</TableHead>
                <TableHead className="hidden sm:table-cell">État</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortRows(data.items, sort, sortKeys).map((product) => (
                <ClickableRow
                  key={product.id}
                  label={`Ouvrir le produit ${product.title}`}
                  onOpen={() => router.push(`/inventaire/produits/${product.id}`)}
                >
                  <TableCell className="font-mono text-xs tabular-nums">{formatProductNumber(product.number)}</TableCell>
                  <TableCell>
                    <div className="font-medium text-foreground">{product.title}</div>
                    {(product.code || product.warehouseName) && (
                      <div className="text-xs text-muted-foreground">
                        {[product.code, [product.warehouseName, product.binLocation].filter(Boolean).join(" · ")]
                          .filter(Boolean)
                          .join(" — ")}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">
                    {quantity(product.quantityOnHand, product.unit)}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums lg:table-cell">
                    {quantity(product.quantityReserved)}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums lg:table-cell">
                    {quantity(product.quantityOnOrder)}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {quantity(product.quantityAvailable, product.unit)}
                  </TableCell>
                  <TableCell className="hidden text-right text-muted-foreground tabular-nums md:table-cell">
                    {product.minimumQuantity ?? "—"} / {product.maximumQuantity ?? "—"}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <StockState product={product} />
                  </TableCell>
                </ClickableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <PaginationBar result={data} onPageChange={setPage} />
    </div>
  );
}
