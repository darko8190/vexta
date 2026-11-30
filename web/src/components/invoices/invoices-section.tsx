"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, MoreHorizontal, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import { EmptyState } from "@/components/layout/empty-state";
import { ClickableRow } from "@/components/layout/clickable-row";
import { UpgradeCta } from "@/components/layout/upgrade-cta";
import { useCanCreate, useIsClientUser } from "@/hooks/use-can-create";
import { PaginationBar } from "@/components/layout/pagination-bar";
import { SearchInput } from "@/components/layout/search-input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useDeleteInvoice, useInvoicesQuery } from "@/hooks/use-invoices";
import { invoiceStatusBadgeVariant, invoiceStatusLabels } from "@/lib/labels";
import type { InvoiceRecord } from "@/lib/types";
import { cn } from "@/lib/utils";
import { StatusPills, useStatusCountsQuery } from "@/components/layout/status-pills";
import type { InvoiceStatus } from "@/lib/types";
import { SortableHead } from "@/components/layout/sortable-head";
import { NUMBER_DESC, sortToQuery, type SortState } from "@/lib/table-sort";
import { BulkActionBar, SelectAllHead, SelectRowCell, useRowSelection, type BulkAction } from "@/components/layout/bulk-actions";
import { BoardViewToggle, StatusBoard, useBoardView, type BoardColumn } from "@/components/layout/status-board";
import { sendWithDefaults } from "@/lib/bulk-send";
import { buildQuery } from "@/lib/api";

/**
 * The board's columns, in the order an invoice lives. No dragging between them: an invoice's
 * state follows what happened to it (sent, paid, overdue), never a drop.
 */
const INVOICE_COLUMNS: BoardColumn<InvoiceStatus>[] = (
  ["Brouillon", "Envoyee", "EnRetard", "PartiellementPayee", "Payee", "TransfereeComptabilite", "Annulee"] as InvoiceStatus[]
).map((key) => ({ key, label: invoiceStatusLabels[key] }));

function formatCurrency(amount: number, currency: string) {
  return new Intl.NumberFormat("fr-CA", { style: "currency", currency }).format(amount);
}

export function InvoicesSection() {
  const router = useRouter();
  const canCreate = useCanCreate();
  const isClient = useIsClientUser();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [boardView, setBoardView] = useBoardView("factures");
  const view = isClient ? "liste" : boardView;

  const [status, setStatus] = useState<InvoiceStatus | "">("");
  const [sort, setSort] = useState<SortState>(NUMBER_DESC);
  const { data, isLoading } = useInvoicesQuery(page, debouncedSearch, undefined, status || undefined, undefined, sortToQuery(sort));
  const sortBy = (next: SortState) => {
    setSort(next);
    setPage(1);
  };
  const { data: statusCounts } = useStatusCountsQuery("invoices", "invoices/statuts");
  const deleteInvoice = useDeleteInvoice();
  const selection = useRowSelection(data?.items ?? [], (invoiceItem) => invoiceItem.id);
  const selectable = canCreate && !isClient;
  const bulkActions: BulkAction<InvoiceRecord>[] = [
    {
      key: "envoyer",
      label: "Envoyer",
      icon: Send,
      applies: (invoiceItem) => invoiceItem.status !== "Annulee",
      confirm: {
        title: "Envoyer les factures sélectionnées ?",
        description: (count) => `${count} facture(s) partiront par courriel au client, avec le message habituel et le PDF.`,
        label: "Envoyer",
      },
      run: (invoiceItem) => sendWithDefaults("invoices", invoiceItem.id, `Facture ${invoiceItem.number}`),
      done: (count) => (count > 1 ? `${count} factures envoyées.` : "Facture envoyée."),
    },
    {
      key: "supprimer",
      label: "Supprimer",
      icon: Trash2,
      destructive: true,
      confirm: {
        title: "Supprimer la sélection ?",
        description: (count) => `${count} facture(s) iront à la corbeille (Paramètres). Vous pourrez les restaurer.`,
      },
      run: (invoiceItem) => deleteInvoice.mutateAsync(invoiceItem.id),
      done: (count) => (count > 1 ? `${count} factures supprimées.` : "Facture supprimée."),
    },
  ];
  const [deleteTarget, setDeleteTarget] = useState<InvoiceRecord | undefined>(undefined);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteInvoice.mutateAsync(deleteTarget.id);
      toast.success("Facture supprimée.");
      setDeleteTarget(undefined);
    } catch {
      toast.error("Impossible de supprimer cette facture.");
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Factures</h2>
          <p className="text-sm text-muted-foreground">
            {isClient ? "Les factures qui vous sont adressées." : "Créez et suivez vos factures clients."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isClient && <BoardViewToggle view={view} onChange={setBoardView} />}
          {canCreate ? (
            <Link href="/factures/nouvelle" className={cn(buttonVariants())}>
              <Plus />
              Nouvelle facture
            </Link>
          ) : isClient ? null : (
            <UpgradeCta />
          )}
        </div>
      </div>

      {view === "tableau" ? (
        <>
          <div className="mb-4">
            <SearchInput value={search} onChange={setSearch} placeholder="Rechercher une facture…" />
          </div>
          <StatusBoard
            queryKey="invoices"
            columns={INVOICE_COLUMNS}
            search={debouncedSearch}
            path={(column, term, paging) => `invoices${buildQuery({ ...paging, search: term, status: column })}`}
            getId={(invoiceItem: InvoiceRecord) => invoiceItem.id}
            getTitle={(invoiceItem) => `${invoiceItem.number} · ${invoiceItem.clientName}`}
            href={(invoiceItem) => `/factures/${invoiceItem.id}`}
            columnOf={(invoiceItem) => invoiceItem.status}
            bulkActions={selectable ? bulkActions : undefined}
            renderCard={(invoiceItem) => (
              <p className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground">
                <span className="truncate">Éch. {invoiceItem.dueDate}</span>
                <span className="shrink-0 font-medium text-foreground tabular-nums">
                  {formatCurrency(invoiceItem.total, invoiceItem.currency)}
                </span>
              </p>
            )}
          />
        </>
      ) : (
      <>

      <StatusPills
        options={(Object.keys(invoiceStatusLabels) as InvoiceStatus[]).map((value) => ({ value, label: invoiceStatusLabels[value] }))}
        value={status}
        onChange={(next) => {
          setStatus(next);
          setPage(1);
        }}
        counts={statusCounts}
        allLabel="Toutes"
      />

      <div className="mb-4">
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Rechercher une facture…" />
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : !data || (data.items.length === 0 && !status) ? (
        <EmptyState
          icon={FileText}
          title={debouncedSearch ? "Aucune facture trouvée" : "Aucune facture pour l'instant"}
          description={
            debouncedSearch
              ? "Essayez une autre recherche."
              : canCreate
                ? "Créez votre première facture pour un client."
                : isClient
                  ? "Aucune facture ne vous est adressée pour l'instant."
                  : "La création de fiches est réservée aux comptes entreprise."
          }
          action={
            !debouncedSearch && !isClient &&
            (canCreate ? (
              <Link href="/factures/nouvelle" className={cn(buttonVariants())}>
                <Plus />
                Nouvelle facture
              </Link>
            ) : (
              <UpgradeCta />
            ))
          }
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          {selectable && (
            <BulkActionBar selection={selection} actions={bulkActions} className="mb-0 rounded-none border-0 border-b" />
          )}
          <Table>
            <TableHeader>
              <TableRow>
                {selectable && <SelectAllHead selection={selection} />}
                <SortableHead label="Numéro" sortKey="numero" sort={sort} onSort={sortBy} />
                <SortableHead label="Client" sortKey="client" sort={sort} onSort={sortBy} />
                <SortableHead label="Statut" sortKey="statut" sort={sort} onSort={sortBy} />
                <SortableHead label="Échéance" sortKey="echeance" sort={sort} onSort={sortBy} />
                <TableHead className="text-right">Total</TableHead>
                {/* Nothing to offer a customer here: every action behind it is refused. */}
                {!isClient && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((invoiceItem) => (
                <ClickableRow
                  key={invoiceItem.id}
                  label={`Ouvrir la facture ${invoiceItem.number}`}
                  onOpen={() => router.push(`/factures/${invoiceItem.id}`)}
                >
                  {selectable && <SelectRowCell selection={selection} row={invoiceItem} label={`la facture ${invoiceItem.number}`} />}
                  <TableCell className="font-medium">
                    <Link href={`/factures/${invoiceItem.id}`} className="hover:underline">
                      {invoiceItem.number}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{invoiceItem.clientName}</TableCell>
                  <TableCell>
                    <Badge variant={invoiceStatusBadgeVariant[invoiceItem.status]}>
                      {invoiceStatusLabels[invoiceItem.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{invoiceItem.dueDate}</TableCell>
                  <TableCell className="text-right font-medium">
                    {formatCurrency(invoiceItem.total, invoiceItem.currency)}
                  </TableCell>
                  {!isClient && (
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Actions" />}>
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem render={<Link href={`/factures/${invoiceItem.id}`} />}>
                          <FileText />
                          Ouvrir la facture
                        </DropdownMenuItem>
                        <DropdownMenuItem render={<Link href={`/factures/${invoiceItem.id}/modifier`} />}>
                          <Pencil />
                          Modifier
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(invoiceItem)}>
                          <Trash2 />
                          Supprimer
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                  )}
                </ClickableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <PaginationBar result={data} onPageChange={setPage} />
      </>
      )}

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(undefined)}
        title="Supprimer cette facture ?"
        description={`La facture « ${deleteTarget?.number} » ira à la corbeille (Paramètres). Vous pourrez la restaurer.`}
        onConfirm={confirmDelete}
        pending={deleteInvoice.isPending}
      />
    </div>
  );
}
