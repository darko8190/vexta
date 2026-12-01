"use client";

import { useState } from "react";
import { Pencil, Plus, Star, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { RequiredMark } from "@/components/ui/required-mark";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { money } from "@/components/products/product-format";
import { useCanManage } from "@/hooks/use-can-create";
import { useProductSuppliersQuery, useSaveProductSuppliers } from "@/hooks/use-products";
import { useSuppliersQuery } from "@/hooks/use-suppliers";
import { ApiError } from "@/lib/api";
import type { ProductSupplier, SaveProductSupplierValues } from "@/lib/types";

function toValues(row: ProductSupplier): SaveProductSupplierValues {
  return {
    supplierId: row.supplierId,
    supplierCode: row.supplierCode,
    cost: row.cost,
    leadTimeDays: row.leadTimeDays,
    isPreferred: row.isPreferred,
    note: row.note,
  };
}

function numberOrNull(text: string) {
  const value = Number(text.replace(",", "."));
  return text.trim() === "" || !Number.isFinite(value) ? null : value;
}

/** Who sells the product to the company: their code for it, their price, how long they take. */
export function ProductSuppliersSection({ productId, unit }: { productId: string; unit?: string | null }) {
  const canManage = useCanManage();
  const { data, isLoading, isError, error, refetch } = useProductSuppliersQuery(productId);
  const save = useSaveProductSuppliers(productId);
  const rows = data ?? [];
  const [editing, setEditing] = useState<ProductSupplier | "new" | null>(null);

  async function saveAll(values: SaveProductSupplierValues[], done: string) {
    try {
      await save.mutateAsync(values);
      toast.success(done);
      return true;
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Les fournisseurs n'ont pas pu être enregistrés.");
      return false;
    }
  }

  function remove(row: ProductSupplier) {
    void saveAll(rows.filter((r) => r.id !== row.id).map(toValues), "Fournisseur retiré.");
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Fournisseurs du produit</h2>
          <p className="text-sm text-muted-foreground">Chez qui l&apos;acheter, sous quel code, à quel prix et en combien de temps.</p>
        </div>
        {canManage && (
          <Button onClick={() => setEditing("new")}>
            <Plus />
            Ajouter un fournisseur
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : isError && !data ? (
        <LoadErrorState
          error={error}
          title="Fournisseurs indisponibles"
          fallback="Les fournisseurs du produit n'ont pas pu être chargés."
          onRetry={() => refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="Aucun fournisseur"
          description="Ajoutez les fournisseurs qui vendent ce produit, ou importez-les dans l'onglet « Produits fournisseurs » du fichier Excel."
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fournisseur</TableHead>
                <TableHead className="hidden md:table-cell">Code fournisseur</TableHead>
                <TableHead className="text-right">Prix</TableHead>
                <TableHead className="hidden text-right md:table-cell">Délai</TableHead>
                {canManage && <TableHead className="w-24" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">{row.supplierName}</span>
                      {row.isPreferred && (
                        <Badge variant="secondary">
                          <Star />
                          Principal
                        </Badge>
                      )}
                    </div>
                    {row.note && <p className="text-xs text-muted-foreground">{row.note}</p>}
                    {row.supplierCode && (
                      <p className="font-mono text-xs text-muted-foreground md:hidden">{row.supplierCode}</p>
                    )}
                  </TableCell>
                  <TableCell className="hidden font-mono text-sm text-muted-foreground md:table-cell">
                    {row.supplierCode ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{money(row.cost, unit)}</TableCell>
                  <TableCell className="hidden text-right text-muted-foreground tabular-nums md:table-cell">
                    {row.leadTimeDays == null ? "—" : `${row.leadTimeDays} j`}
                  </TableCell>
                  {canManage && (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label="Modifier" onClick={() => setEditing(row)}>
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Retirer ${row.supplierName}`}
                          disabled={save.isPending}
                          onClick={() => remove(row)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {editing !== null && (
        <SupplierDialog
          row={editing === "new" ? null : editing}
          taken={rows.filter((r) => editing === "new" || r.id !== editing.id).map((r) => r.supplierId)}
          pending={save.isPending}
          onClose={() => setEditing(null)}
          onSave={async (values) => {
            const others = rows.filter((r) => editing === "new" || r.id !== editing.id).map(toValues);
            // One usual supplier: ticking this one unticks the others.
            const list = [...(values.isPreferred ? others.map((o) => ({ ...o, isPreferred: false })) : others), values];
            if (await saveAll(list, "Fournisseur enregistré.")) setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function SupplierDialog({
  row,
  taken,
  pending,
  onClose,
  onSave,
}: {
  row: ProductSupplier | null;
  taken: string[];
  pending: boolean;
  onClose: () => void;
  onSave: (values: SaveProductSupplierValues) => void;
}) {
  const { data: suppliers } = useSuppliersQuery("");
  const choices = (suppliers ?? []).filter((s) => !taken.includes(s.id));
  const [supplierId, setSupplierId] = useState(row?.supplierId ?? "");
  const [code, setCode] = useState(row?.supplierCode ?? "");
  const [cost, setCost] = useState(row?.cost?.toString() ?? "");
  const [lead, setLead] = useState(row?.leadTimeDays?.toString() ?? "");
  const [preferred, setPreferred] = useState(row?.isPreferred ?? false);
  const [note, setNote] = useState(row?.note ?? "");

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{row ? "Modifier le fournisseur" : "Ajouter un fournisseur"}</DialogTitle>
          <DialogDescription>Son code et son prix pour ce produit.</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="ps-supplier">
              Fournisseur
              <RequiredMark />
            </FieldLabel>
            <Select value={supplierId} onValueChange={(value) => setSupplierId(value ?? "")} disabled={Boolean(row)}>
              <SelectTrigger id="ps-supplier" className="w-full">
                <SelectValue placeholder="Choisir un fournisseur">
                  {(value: string) =>
                    (suppliers ?? []).find((s) => s.id === value)?.name ?? row?.supplierName ?? "Choisir un fournisseur"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {choices.map((supplier) => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="ps-code">Code fournisseur</FieldLabel>
              <Input id="ps-code" value={code} maxLength={100} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ps-cost">Prix</FieldLabel>
              <Input id="ps-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ps-lead">Délai (jours)</FieldLabel>
              <Input id="ps-lead" inputMode="numeric" value={lead} onChange={(e) => setLead(e.target.value.replace(/\D/g, ""))} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ps-note">Note</FieldLabel>
              <Input id="ps-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <Checkbox checked={preferred} onCheckedChange={(checked) => setPreferred(checked === true)} />
            Fournisseur principal
          </label>
        </FieldGroup>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Annuler</DialogClose>
          <Button
            disabled={!supplierId || pending}
            onClick={() =>
              onSave({
                supplierId,
                supplierCode: code.trim() || null,
                cost: numberOrNull(cost),
                leadTimeDays: lead ? Number(lead) : null,
                isPreferred: preferred,
                note: note.trim() || null,
              })
            }
          >
            {pending && <Spinner />}
            Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
