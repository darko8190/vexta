"use client";

import { useState } from "react";
import Link from "next/link";
import { PackageCheck, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { SearchInput } from "@/components/layout/search-input";
import { SortableHead } from "@/components/layout/sortable-head";
import { GoodsReceiptSheet } from "@/components/purchasing/goods-receipt-sheet";
import { usePendingReceiptLinesQuery } from "@/hooks/use-suppliers";
import { formatDateOnly, todayIso } from "@/lib/dates";
import { purchaseOrderStatusBadgeVariant, purchaseOrderStatusLabels } from "@/lib/labels";
import { byKeys, sortRows, type SortState } from "@/lib/table-sort";
import { matchesSearch } from "@/lib/text-match";
import { formatProjectNumber, type PendingReceiptLine } from "@/lib/types";
import { cn } from "@/lib/utils";

function quantity(value: number): string {
  return value.toLocaleString("fr-CA", { maximumFractionDigits: 3 });
}

/**
 * Every product line ordered from a supplier and not yet arrived — orders placed or partly
 * received — so whoever is at the yard sees what to expect, and receives it from here.
 */
export function PendingReceiptsSection() {
  const { data, isLoading, isError, error, refetch } = usePendingReceiptLinesQuery();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortState | null>(null);
  const [receiving, setReceiving] = useState<PendingReceiptLine | null>(null);

  const today = todayIso();
  const items = (data ?? []).filter((line) =>
    matchesSearch(search, line.description, line.supplierName, line.orderNumber, line.projectNumber),
  );
  const rows = sortRows(
    items,
    sort,
    byKeys((line) => ({
      produit: line.description,
      commande: line.orderNumber,
      fournisseur: line.supplierName,
      attendu: line.expectedOn ?? line.orderedOn,
      restant: line.remaining,
    })),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Réceptions en attente</h2>
          <p className="text-sm text-muted-foreground">
            Les produits commandés aux fournisseurs qui ne sont pas encore tous arrivés.
          </p>
        </div>
        <SearchInput value={search} onChange={setSearch} placeholder="Produit, fournisseur, commande…" className="sm:w-72" />
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : isError ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : (data ?? []).length === 0 ? (
        <EmptyState
          icon={PackageCheck}
          title="Rien en attente"
          description="Tout ce qui a été commandé aux fournisseurs est arrivé."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableHead label="Produit" sortKey="produit" sort={sort} onSort={setSort} />
                <SortableHead label="Commande" sortKey="commande" sort={sort} onSort={setSort} />
                <SortableHead label="Fournisseur" sortKey="fournisseur" sort={sort} onSort={setSort} className="hidden md:table-cell" />
                <SortableHead label="Attendu le" sortKey="attendu" sort={sort} onSort={setSort} className="hidden sm:table-cell" />
                <TableHead className="text-right">Reçu</TableHead>
                <SortableHead label="Restant" sortKey="restant" sort={sort} onSort={setSort} className="text-right" />
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                    Aucune ligne ne correspond à « {search} ».
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((line) => {
                  const due = line.expectedOn;
                  const late = due !== null && due < today;
                  return (
                    <TableRow key={line.id}>
                      <TableCell>
                        <div className="font-medium text-foreground">{line.description}</div>
                        {line.projectId && line.projectNumber != null && (
                          <Link
                            href={`/projets/${line.projectId}`}
                            className="text-xs text-muted-foreground underline-offset-4 hover:underline"
                          >
                            {formatProjectNumber(line.projectNumber)}
                          </Link>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="tabular-nums">{line.orderNumber}</span>
                          <Badge variant={purchaseOrderStatusBadgeVariant[line.status]}>
                            {purchaseOrderStatusLabels[line.status]}
                          </Badge>
                        </div>
                        <div className="truncate text-xs text-muted-foreground md:hidden">{line.supplierName}</div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{line.supplierName}</TableCell>
                      <TableCell className={cn("hidden sm:table-cell", late && "font-medium text-destructive")}>
                        {due ? formatDateOnly(due) : <span className="text-muted-foreground">Non précisé</span>}
                        {late && " · en retard"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {quantity(line.received)} / {quantity(line.quantity)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {quantity(line.remaining)}
                        {line.unit ? ` ${line.unit}` : ""}
                      </TableCell>
                      <TableCell>
                        <Button size="sm" variant="outline" onClick={() => setReceiving(line)}>
                          <Truck />
                          Recevoir
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {receiving && (
        <GoodsReceiptSheet
          key={receiving.purchaseOrderId}
          open
          onOpenChange={(next) => !next && setReceiving(null)}
          orderId={receiving.purchaseOrderId}
          orderNumber={receiving.orderNumber}
        />
      )}
    </div>
  );
}
