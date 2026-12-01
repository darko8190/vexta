"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, BookOpen, Building2, MoreHorizontal, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { SearchInput } from "@/components/layout/search-input";
import { WorkbookMenu } from "@/components/import-export/workbook-menu";
import { SupplierFormSheet } from "@/components/purchasing/supplier-form-sheet";
import { SupplierCatalogDialog } from "@/components/purchasing/supplier-catalog-dialog";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useDeleteSupplier, useInviteSupplier, useSaveSupplier, useSuppliersQuery } from "@/hooks/use-suppliers";
import { useIsOwner } from "@/hooks/use-can-create";
import { ApiError } from "@/lib/api";
import { formatDateOnly } from "@/lib/dates";
import type { Supplier } from "@/lib/types";
import { DataTable, type DataColumn } from "@/components/layout/data-table";
import type { BulkAction } from "@/components/layout/bulk-actions";
import { matchesColumnFilters, type TableFilters } from "@/lib/table-filters";
import { sortRows, type SortState } from "@/lib/table-sort";

const STATE_OPTIONS = [
  { value: "actif", label: "Actif" },
  { value: "inactif", label: "Inactif" },
];

/** A supplier's value in one column, as the filters and the sort read it. */
function fieldOf(supplier: Supplier, key: string): string | number | null {
  switch (key) {
    case "nom":
      return supplier.name;
    case "contact":
      return supplier.contactName;
    case "telephone":
      return supplier.phone;
    case "courriel":
      return supplier.email;
    case "ville":
      return supplier.city;
    case "compte":
      return supplier.accountNumber;
    case "commandes":
      return supplier.orderCount;
    case "enCours":
      return supplier.openOrderCount;
    case "etat":
      return supplier.isActive ? "actif" : "inactif";
    case "invitation":
      return supplier.invitationSentAt;
    default:
      return null;
  }
}

/**
 * Pattern 1 — List / Index. Who the company buys from, as a table or as cards, with the same
 * columns, filters, sort and quick edit as every other list. A row opens the supplier's file.
 */
export function SuppliersSection() {
  const router = useRouter();
  const save = useSaveSupplier();
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const debounced = useDebouncedValue(search);

  const { data, isLoading, isError, error, refetch } = useSuppliersQuery(debounced, showInactive);
  const remove = useDeleteSupplier();
  const invite = useInviteSupplier();
  const isOwner = useIsOwner();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | undefined>(undefined);
  const [catalogOf, setCatalogOf] = useState<Supplier | undefined>(undefined);

  const formKey = `${editing?.id ?? "nouveau"}-${formOpen}`;

  /**
   * Sends the supplier an invitation to open their own space.
   *
   * The failures are worth saying out loud rather than swallowing: Mailgun unconfigured, no
   * address on the card, one already sent today. Each one is something the person can act on,
   * and a button that silently does nothing is the worst of the three.
   */
  async function onInvite(supplier: Supplier) {
    try {
      await invite.mutateAsync(supplier.id);
      toast.success(`Invitation envoyée à ${supplier.name}.`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'envoyer l'invitation.");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    try {
      await remove.mutateAsync(deleteTarget.id);
      toast.success("Fournisseur supprimé.");
      setDeleteTarget(undefined);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de supprimer ce fournisseur.");
    }
  }

  const addButton = (
    <Button
      onClick={() => {
        setEditing(undefined);
        setFormOpen(true);
      }}
    >
      <Plus />
      Nouveau fournisseur
    </Button>
  );

  const items = data ?? [];

  // The whole list is in hand, so the filters and the sort are applied here rather than by the API.
  const [filters, setFilters] = useState<TableFilters>({});
  const [sort, setSort] = useState<SortState>({ key: "nom", dir: "asc" });
  const rows = sortRows(
    items.filter((supplier) => matchesColumnFilters(filters, (key) => fieldOf(supplier, key))),
    sort,
    (supplier, key) => fieldOf(supplier, key),
  );

  async function saveRow(supplier: Supplier, changes: Record<string, string>) {
    const text = (key: string, current: string | null) => (key in changes ? changes[key].trim() || null : current);
    await save.mutateAsync({
      id: supplier.id,
      values: {
        name: "nom" in changes ? changes.nom.trim() || supplier.name : supplier.name,
        contactName: text("contact", supplier.contactName),
        email: text("courriel", supplier.email),
        phone: text("telephone", supplier.phone),
        website: supplier.website,
        accountNumber: text("compte", supplier.accountNumber),
        line1: supplier.line1,
        city: text("ville", supplier.city),
        province: supplier.province,
        postalCode: supplier.postalCode,
        country: supplier.country,
        notes: supplier.notes,
        isActive: "etat" in changes ? changes.etat === "actif" : supplier.isActive,
      },
    });
  }

  const bulkActions: BulkAction<Supplier>[] = [
    {
      key: "supprimer",
      label: "Supprimer",
      icon: Trash2,
      destructive: true,
      confirm: {
        title: "Supprimer la sélection ?",
        description: (count) => `${count} fournisseur(s) seront effacés. Un fournisseur avec des commandes ne peut pas l'être.`,
      },
      run: (supplier) => remove.mutateAsync(supplier.id),
      done: (count) => `${count} fournisseur(s) supprimé(s).`,
    },
  ];

  const columns: DataColumn<Supplier>[] = [
    {
      key: "nom",
      label: "Nom",
      locked: true,
      sortable: true,
      filter: { type: "text" },
      edit: { type: "text", value: (supplier) => supplier.name },
      cell: (supplier) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-foreground">{supplier.name}</span>
          {supplier.isOnVexta && (
            <Badge variant="outline" className="gap-1">
              <BadgeCheck className="size-3.5" aria-hidden="true" />
              Sur Vexta
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "contact",
      label: "Contact",
      sortable: true,
      filter: { type: "text" },
      edit: { type: "text", value: (supplier) => supplier.contactName ?? "" },
      cell: (supplier) => supplier.contactName ?? <span className="text-muted-foreground">—</span>,
    },
    {
      key: "telephone",
      label: "Téléphone",
      sortable: true,
      filter: { type: "text" },
      edit: { type: "text", value: (supplier) => supplier.phone ?? "" },
      cell: (supplier) => supplier.phone ?? <span className="text-muted-foreground">—</span>,
    },
    {
      key: "courriel",
      label: "Courriel",
      sortable: true,
      filter: { type: "text" },
      edit: { type: "text", value: (supplier) => supplier.email ?? "" },
      cell: (supplier) => supplier.email ?? <span className="text-muted-foreground">—</span>,
    },
    {
      key: "ville",
      label: "Ville",
      sortable: true,
      filter: { type: "text" },
      edit: { type: "text", value: (supplier) => supplier.city ?? "" },
      cell: (supplier) => supplier.city ?? <span className="text-muted-foreground">—</span>,
    },
    {
      key: "compte",
      label: "No de compte",
      sortable: true,
      hiddenByDefault: true,
      filter: { type: "text" },
      edit: { type: "text", value: (supplier) => supplier.accountNumber ?? "" },
      cell: (supplier) => supplier.accountNumber ?? <span className="text-muted-foreground">—</span>,
    },
    {
      key: "commandes",
      label: "Commandes",
      sortable: true,
      filter: { type: "number" },
      cellClassName: "tabular-nums",
      cell: (supplier) => supplier.orderCount,
    },
    {
      key: "enCours",
      label: "En cours",
      sortable: true,
      filter: { type: "number" },
      cellClassName: "tabular-nums",
      cell: (supplier) =>
        supplier.openOrderCount > 0 ? (
          <Badge variant="outline">{supplier.openOrderCount}</Badge>
        ) : (
          <span className="text-muted-foreground">0</span>
        ),
    },
    {
      key: "invitation",
      label: "Invitation Vexta",
      hiddenByDefault: true,
      sortable: true,
      cell: (supplier) =>
        supplier.isOnVexta ? (
          <span className="text-muted-foreground">Déjà sur Vexta</span>
        ) : supplier.invitationSentAt ? (
          `Envoyée le ${formatDateOnly(supplier.invitationSentAt)}`
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "etat",
      label: "État",
      sortable: true,
      filter: { type: "select", options: STATE_OPTIONS },
      edit: { type: "select", value: (supplier) => (supplier.isActive ? "actif" : "inactif"), options: STATE_OPTIONS },
      cell: (supplier) =>
        supplier.isActive ? <Badge variant="secondary">Actif</Badge> : <Badge variant="outline">Inactif</Badge>,
    },
  ];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Fournisseurs</h2>
          <p className="text-sm text-muted-foreground">
            Les cours, les grossistes et les boutiques chez qui vous achetez.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WorkbookMenu entity="fournisseurs" label="fournisseurs" />
          {addButton}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-4">
        <Field className="w-full sm:w-72">
          <FieldLabel htmlFor="supplier-search">Rechercher</FieldLabel>
          <SearchInput
            id="supplier-search"
            className="sm:w-full"
            value={search}
            onChange={setSearch}
            placeholder="Nom, contact ou numéro de compte…"
          />
        </Field>

        <Field orientation="horizontal" className="pb-2">
          <Checkbox
            id="supplier-inactive"
            checked={showInactive}
            onCheckedChange={(checked) => setShowInactive(checked === true)}
          />
          <FieldLabel htmlFor="supplier-inactive" className="font-normal">
            Afficher les inactifs
          </FieldLabel>
        </Field>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : isError ? (
        <LoadErrorState
          error={error}
          title="Fournisseurs indisponibles"
          fallback="Les fournisseurs n'ont pas pu être chargés."
          onRetry={() => refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={debounced ? "Aucun fournisseur trouvé" : "Aucun fournisseur"}
          description={
            debounced
              ? "Aucun nom, contact ou numéro de compte ne correspond."
              : "Ajoutez une cour ou un grossiste : il faut quelqu'un chez qui commander avant de pouvoir écrire une commande."
          }
          action={debounced ? undefined : addButton}
        />
      ) : (
        <DataTable
          id="fournisseurs"
          columns={columns}
          rows={rows}
          getRowId={(supplier) => supplier.id}
          rowLabel={(supplier) => `Ouvrir la fiche de ${supplier.name}`}
          onOpen={(supplier) => router.push(`/approvisionnement/fournisseurs/${supplier.id}`)}
          onSaveRow={saveRow}
          filters={filters}
          onFiltersChange={setFilters}
          sort={sort}
          onSortChange={setSort}
          bulkActions={isOwner ? bulkActions : undefined}
          actions={(supplier) => (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="icon" className="shrink-0" aria-label={`Actions pour ${supplier.name}`}>
                    <MoreHorizontal />
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => router.push(`/approvisionnement/fournisseurs/${supplier.id}`)}>
                  <Pencil />
                  Ouvrir la fiche
                </DropdownMenuItem>
                {supplier.isOnVexta && (
                  <DropdownMenuItem onClick={() => setCatalogOf(supplier)}>
                    <BookOpen />
                    Voir le catalogue
                  </DropdownMenuItem>
                )}
                {/* Nothing to tell a company that is already here, and nothing to send
                    somebody whose card has no address. */}
                {!supplier.isOnVexta && supplier.email && (
                  <DropdownMenuItem disabled={invite.isPending} onClick={() => void onInvite(supplier)}>
                    <Send />
                    {supplier.invitationSentAt ? "Renvoyer l'invitation" : "Inviter sur Vexta"}
                  </DropdownMenuItem>
                )}
                {isOwner && (
                  <DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(supplier)}>
                    <Trash2 />
                    Supprimer
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        />
      )}

      {catalogOf && <SupplierCatalogDialog supplier={catalogOf} onClose={() => setCatalogOf(undefined)} />}

      <SupplierFormSheet key={formKey} open={formOpen} onOpenChange={setFormOpen} supplier={editing} />

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(undefined)}
        title="Supprimer ce fournisseur ?"
        description={`${deleteTarget?.name ?? ""} sera effacé. Un fournisseur avec des commandes ne peut pas être supprimé — rendez-le inactif.`}
        onConfirm={confirmDelete}
        pending={remove.isPending}
      />
    </div>
  );
}
