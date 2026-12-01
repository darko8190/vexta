"use client";

import { WorkbookMenu } from "@/components/import-export/workbook-menu";
import { useState } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2, Warehouse as WarehouseIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { useCanManage } from "@/hooks/use-can-create";
import { useLocationsQuery } from "@/hooks/use-hr";
import {
  useDeleteWarehouse,
  useSaveWarehouse,
  useWarehouseProductsQuery,
  useWarehousesQuery,
  type Warehouse,
} from "@/hooks/use-warehouses";
import { ApiError } from "@/lib/api";
import { formatAmount } from "@/lib/money";
import { cn } from "@/lib/utils";

const NO_LOCATION = "__none__";

function quantity(value: number) {
  return value.toLocaleString("fr-CA", { maximumFractionDigits: 3 });
}

/**
 * Inventaire › Entrepôts. Pattern 8 — Split Pane at desktop width: the places stock is kept on
 * the left, what is kept in the chosen one on the right. Each product says which warehouse and
 * which shelf, from its own record; the count stays the product's.
 */
export function WarehousesSection() {
  const canManage = useCanManage();
  const { data, isLoading, isError, error, refetch } = useWarehousesQuery();
  const remove = useDeleteWarehouse();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Warehouse | null | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<Warehouse | null>(null);

  const warehouses = data ?? [];
  const selected = warehouses.find((item) => item.id === selectedId) ?? warehouses[0] ?? null;

  const addButton = canManage ? (
    <Button onClick={() => setEditing(null)}>
      <Plus />
      Ajouter un entrepôt
    </Button>
  ) : undefined;

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await remove.mutateAsync(deleteTarget.id);
      toast.success("Entrepôt supprimé. Ses produits restent, sans entrepôt.");
      setDeleteTarget(null);
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Impossible de supprimer l'entrepôt.");
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Entrepôts</h2>
          <p className="text-sm text-muted-foreground">
            Où les choses sont rangées, et combien il en reste à chaque endroit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WorkbookMenu entity="entrepots" label="entrepôts" />
          {addButton}
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : isError ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : warehouses.length === 0 ? (
        <EmptyState
          icon={WarehouseIcon}
          title="Aucun entrepôt"
          description="Ajoutez l'atelier, la cour ou le camion où vous gardez du stock, puis choisissez-le dans la fiche de chaque produit."
          action={addButton}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(16rem,22rem)_1fr]">
          <ul className="space-y-2">
            {warehouses.map((warehouse) => (
              <li key={warehouse.id}>
                <div
                  className={cn(
                    "flex items-start gap-2 rounded-lg border bg-card p-3 transition-colors",
                    selected?.id === warehouse.id ? "border-primary" : "border-border hover:bg-muted/40",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(warehouse.id)}
                    className="min-w-0 flex-1 text-left focus-visible:outline-none"
                    aria-pressed={selected?.id === warehouse.id}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">{warehouse.name}</span>
                      {warehouse.code && <span className="font-mono text-xs text-muted-foreground">{warehouse.code}</span>}
                      {warehouse.isDefault && <Badge variant="secondary">Par défaut</Badge>}
                      {!warehouse.isActive && <Badge variant="outline">Inactif</Badge>}
                    </span>
                    {warehouse.address && <span className="block text-xs text-muted-foreground">{warehouse.address}</span>}
                    <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
                      {warehouse.productCount} produit{warehouse.productCount > 1 ? "s" : ""} · {quantity(warehouse.units)} unités ·{" "}
                      {formatAmount(warehouse.stockValue)}
                    </span>
                  </button>
                  {canManage && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button variant="ghost" size="icon-sm" aria-label={`Actions pour ${warehouse.name}`} />}
                      >
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditing(warehouse)}>
                          <Pencil />
                          Modifier
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(warehouse)}>
                          <Trash2 />
                          Supprimer
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {selected && <WarehouseProducts warehouse={selected} />}
        </div>
      )}

      {editing !== undefined && (
        <WarehouseFormSheet key={editing?.id ?? "new"} warehouse={editing} onClose={() => setEditing(undefined)} />
      )}

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Supprimer cet entrepôt ?"
        description={`« ${deleteTarget?.name ?? ""} » sera supprimé. Ses produits et leurs quantités restent, sans entrepôt.`}
        onConfirm={() => void confirmDelete()}
        pending={remove.isPending}
      />
    </div>
  );
}

function WarehouseProducts({ warehouse }: { warehouse: Warehouse }) {
  const { data, isLoading } = useWarehouseProductsQuery(warehouse.id);
  const products = data ?? [];

  return (
    <section className="min-w-0">
      <h3 className="mb-2 text-sm font-semibold text-foreground">Rangé dans {warehouse.name}</h3>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Produit</TableHead>
              <TableHead>Emplacement</TableHead>
              <TableHead className="text-right">Quantité</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={3}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ) : products.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="py-6 text-center text-muted-foreground">
                  Aucun produit ici. Choisissez cet entrepôt dans la fiche d&apos;un produit.
                </TableCell>
              </TableRow>
            ) : (
              products.map((product) => {
                const low = product.minimumQuantity != null && product.quantityOnHand <= product.minimumQuantity;
                return (
                  <TableRow key={product.id}>
                    <TableCell>
                      <a href={`/inventaire/produits/${product.id}`} className="underline-offset-4 hover:underline">
                        {product.title}
                      </a>
                      {product.code && <span className="ml-2 font-mono text-xs text-muted-foreground">{product.code}</span>}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{product.binLocation ?? "—"}</TableCell>
                    <TableCell className={cn("text-right tabular-nums", low && "text-destructive")}>
                      {quantity(product.quantityOnHand)} {product.unit ?? ""}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function WarehouseFormSheet({ warehouse, onClose }: { warehouse: Warehouse | null; onClose: () => void }) {
  const save = useSaveWarehouse();
  const { data: locations } = useLocationsQuery();
  const [name, setName] = useState(warehouse?.name ?? "");
  const [code, setCode] = useState(warehouse?.code ?? "");
  const [locationId, setLocationId] = useState(warehouse?.companyLocationId ?? "");
  const [notes, setNotes] = useState(warehouse?.notes ?? "");
  const [isDefault, setIsDefault] = useState(warehouse?.isDefault ?? false);
  const [isActive, setIsActive] = useState(warehouse?.isActive ?? true);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      toast.error("Donnez un nom à l'entrepôt.");
      return;
    }
    try {
      await save.mutateAsync({
        id: warehouse?.id,
        values: {
          name: name.trim(),
          code: code.trim() || null,
          companyLocationId: locationId || null,
          notes: notes.trim() || null,
          isDefault,
          isActive,
        },
      });
      toast.success(warehouse ? "Entrepôt enregistré." : "Entrepôt ajouté.");
      onClose();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Impossible d'enregistrer l'entrepôt.");
    }
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{warehouse ? warehouse.name : "Nouvel entrepôt"}</SheetTitle>
          <SheetDescription>Un endroit où vous gardez du stock : l&apos;atelier, la cour, un camion.</SheetDescription>
        </SheetHeader>
        <form id="warehouse-form" className="flex-1 overflow-y-auto px-4" onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <div className="grid grid-cols-[1fr_8rem] gap-3">
              <Field>
                <FieldLabel htmlFor="warehouse-name">
                  Nom <RequiredMark />
                </FieldLabel>
                <Input id="warehouse-name" value={name} maxLength={100} onChange={(event) => setName(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="warehouse-code">Code</FieldLabel>
                <Input id="warehouse-code" value={code} maxLength={30} onChange={(event) => setCode(event.target.value)} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="warehouse-location">Adresse</FieldLabel>
              <Select
                value={locationId || NO_LOCATION}
                onValueChange={(value: string | null) => setLocationId(!value || value === NO_LOCATION ? "" : value)}
              >
                <SelectTrigger id="warehouse-location" className="w-full">
                  <SelectValue>
                    {(value: string) => {
                      if (!value || value === NO_LOCATION) return "Aucune adresse";
                      const location = locations?.find((item) => item.id === value);
                      return location ? `${location.label} — ${location.line1}, ${location.city}` : (warehouse?.address ?? "Chargement…");
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_LOCATION}>Aucune adresse</SelectItem>
                  {(locations ?? []).map((location) => (
                    <SelectItem key={location.id} value={location.id}>
                      {location.label} — {location.line1}, {location.city}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>Les adresses de l&apos;entreprise, dans Paramètres › Entreprise.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="warehouse-notes">Notes</FieldLabel>
              <Textarea id="warehouse-notes" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </Field>
            <Field orientation="horizontal">
              <Checkbox id="warehouse-default" checked={isDefault} onCheckedChange={(checked) => setIsDefault(checked === true)} />
              <FieldLabel htmlFor="warehouse-default" className="font-normal">
                Entrepôt par défaut des nouveaux produits
              </FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <Checkbox id="warehouse-active" checked={isActive} onCheckedChange={(checked) => setIsActive(checked === true)} />
              <FieldLabel htmlFor="warehouse-active" className="font-normal">
                Actif
              </FieldLabel>
            </Field>
          </FieldGroup>
        </form>
        <SheetFooter>
          <Button type="submit" form="warehouse-form" disabled={save.isPending}>
            {save.isPending && <Spinner />}
            {warehouse ? "Enregistrer" : "Ajouter l'entrepôt"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
