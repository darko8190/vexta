"use client";

import { useState } from "react";
import { PackageCheck, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { PaginationBar } from "@/components/layout/pagination-bar";
import { SearchInput } from "@/components/layout/search-input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useDeleteGoodsReceipt, useGoodsReceiptsQuery, usePurchaseOrdersQuery } from "@/hooks/use-suppliers";
import { GoodsReceiptSheet } from "@/components/purchasing/goods-receipt-sheet";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatAmount } from "@/lib/money";
import { useIsOwner } from "@/hooks/use-can-create";
import { ApiError } from "@/lib/api";
import { formatDateOnly } from "@/lib/dates";
import type { GoodsReceipt, PurchaseOrder } from "@/lib/types";

/**
 * Pattern 1 — List / Index. What arrived, and against which order.
 *
 * A delivery is noted against its order — from the order itself, or from here after picking it —
 * are known. This is the list of everything that has come in — read by whoever reconciles the
 * supplier's invoice at the end of the month.
 */
/** Deliveries noted. On a supplier's or an order's file, only theirs. */
export function GoodsReceiptsSection({ supplierId, orderId }: { supplierId?: string; orderId?: string } = {}) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search);

  const { data, isLoading, isError, error, refetch, isPlaceholderData } = useGoodsReceiptsQuery(
    page,
    debounced,
    { supplierId, orderId },
  );
  const remove = useDeleteGoodsReceipt();
  const isOwner = useIsOwner();

  const [deleteTarget, setDeleteTarget] = useState<GoodsReceipt | undefined>(undefined);
  const [picking, setPicking] = useState(false);
  const [receiving, setReceiving] = useState<PurchaseOrder | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;

    try {
      await remove.mutateAsync(deleteTarget.id);
      toast.success("Réception retirée. La commande revient à ce que les autres livraisons disent.");
      setDeleteTarget(undefined);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de retirer cette réception.");
    }
  }

  const items = data?.items ?? [];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Réceptions</h2>
          <p className="text-sm text-muted-foreground">
            Ce qui est entré par la porte arrière, livraison par livraison.
          </p>
        </div>
        <Button onClick={() => setPicking(true)}>
          <Plus />
          Ajouter une réception
        </Button>
      </div>

      {picking && (
        <PickOrderDialog
          onClose={() => setPicking(false)}
          onPick={(order) => {
            setPicking(false);
            setReceiving(order);
          }}
        />
      )}

      {receiving && (
        <GoodsReceiptSheet
          key={receiving.id}
          open
          onOpenChange={(open) => !open && setReceiving(null)}
          orderId={receiving.id}
          orderNumber={receiving.number}
        />
      )}

      <div className="mb-4">
        <Field className="w-full sm:w-96">
          <FieldLabel htmlFor="receipt-search">Rechercher</FieldLabel>
          <SearchInput
            id="receipt-search"
            className="sm:w-full"
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder="Numéro de commande, fournisseur ou bon de livraison…"
          />
        </Field>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : isError && (!data || isPlaceholderData) ? (
        <LoadErrorState
          error={error}
          title="Réceptions indisponibles"
          fallback="Les réceptions n'ont pas pu être chargées."
          onRetry={() => refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={PackageCheck}
          title={debounced ? "Aucune réception trouvée" : "Aucune réception"}
          description={
            debounced
              ? "Aucun numéro, fournisseur ou bon de livraison ne correspond."
              : "Les réceptions se notent depuis la commande concernée : c'est là qu'on sait ce qui reste à recevoir."
          }
        />
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reçue le</TableHead>
                  <TableHead>Commande</TableHead>
                  <TableHead className="hidden sm:table-cell">Fournisseur</TableHead>
                  <TableHead className="hidden lg:table-cell">Bon de livraison</TableHead>
                  <TableHead className="text-right">Lignes</TableHead>
                  {isOwner && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((receipt) => (
                  <TableRow key={receipt.id}>
                    <TableCell className="tabular-nums text-foreground">
                      {formatDateOnly(receipt.receivedOn)}
                      <div className="truncate text-xs text-muted-foreground sm:hidden">
                        {receipt.supplierName}
                      </div>
                    </TableCell>

                    <TableCell className="font-medium tabular-nums text-foreground">
                      {receipt.orderNumber}
                    </TableCell>

                    <TableCell className="hidden sm:table-cell">
                      <span className="truncate text-foreground">{receipt.supplierName}</span>
                    </TableCell>

                    <TableCell className="hidden text-muted-foreground lg:table-cell">
                      {receipt.slipNumber || "—"}
                    </TableCell>

                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {receipt.lineCount}
                    </TableCell>

                    {isOwner && (
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Retirer la réception du ${formatDateOnly(receipt.receivedOn)}`}
                          onClick={() => setDeleteTarget(receipt)}
                        >
                          <Trash2 />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <PaginationBar result={data} onPageChange={setPage} />
        </>
      )}

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(undefined)}
        title="Retirer cette réception ?"
        description={`La livraison du ${formatDateOnly(deleteTarget?.receivedOn)} sera effacée et la commande ${deleteTarget?.orderNumber ?? ""} reviendra à ce que les autres livraisons disent.`}
        onConfirm={confirmDelete}
        pending={remove.isPending}
      />
    </div>
  );
}

/** A delivery is noted against an order: this picks the order still waiting for something. */
function PickOrderDialog({ onClose, onPick }: { onClose: () => void; onPick: (order: PurchaseOrder) => void }) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search);
  const { data, isLoading } = usePurchaseOrdersQuery(1, debounced);
  const open = (data?.items ?? []).filter(
    (order) => order.status === "Envoyee" || order.status === "PartiellementRecue" || order.status === "Brouillon",
  );

  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Ajouter une réception</DialogTitle>
          <DialogDescription>Choisissez la commande à laquelle la livraison répond.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 px-4 pb-4">
          <SearchInput
            id="receipt-order-search"
            className="sm:w-full"
            value={search}
            onChange={setSearch}
            placeholder="Numéro de commande ou fournisseur…"
          />
          {isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : open.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Aucune commande en attente de livraison. Créez d&apos;abord la commande dans Commandes.
            </p>
          ) : (
            <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {open.map((order) => (
                <li key={order.id}>
                  <button
                    type="button"
                    onClick={() => onPick(order)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                  >
                    <span className="min-w-0">
                      <span className="font-medium text-foreground">{order.number}</span>
                      <span className="text-muted-foreground"> · {order.supplierName}</span>
                      <span className="block text-xs text-muted-foreground">
                        Commandée le {formatDateOnly(order.orderedOn)} · {order.lineCount} ligne{order.lineCount > 1 ? "s" : ""}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{formatAmount(order.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
