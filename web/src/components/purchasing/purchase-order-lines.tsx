"use client";

import { useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Spinner } from "@/components/ui/spinner";
import { purchaseOrderValues } from "@/components/purchasing/purchase-order-sheet";
import { useSavePurchaseOrder } from "@/hooks/use-suppliers";
import { ApiError } from "@/lib/api";
import { formatAmount } from "@/lib/money";
import { ex } from "@/lib/placeholders";
import type { PurchaseOrderDetail } from "@/lib/types";

/** A line being edited. The key is local and never sent: a new line has no id yet. */
interface Row {
  key: string;
  id: string | null;
  productId: string | null;
  description: string;
  unit: string;
  quantity: string;
  unitCost: string;
  /** How much of this line has already arrived. Nothing can drop a line that has. */
  received: number;
}

function blankRow(): Row {
  return {
    key: `nouvelle-${Math.random().toString(36).slice(2)}`,
    id: null,
    productId: null,
    description: "",
    unit: "",
    quantity: "1",
    unitCost: "",
    received: 0,
  };
}

function toRows(detail: PurchaseOrderDetail): Row[] {
  if (detail.lines.length === 0) return [blankRow()];
  return detail.lines.map((line) => ({
    key: line.id,
    id: line.id,
    productId: line.productId,
    description: line.description,
    unit: line.unit ?? "",
    quantity: String(line.quantity).replace(".", ","),
    unitCost: String(line.unitCost).replace(".", ","),
    received: line.quantityReceived,
  }));
}

function parse(value: string): number {
  const parsed = Number(value.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * The products on an order, written in one sitting and saved as a whole set: writing an order
 * is adding, renaming and removing in the same minute. A line something arrived against stays.
 */
export function PurchaseOrderLines({ detail, canEdit }: { detail: PurchaseOrderDetail; canEdit: boolean }) {
  const save = useSavePurchaseOrder();
  const [rows, setRows] = useState<Row[]>(() => toRows(detail));
  const [dirty, setDirty] = useState(false);

  function edit(key: string, change: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
    setDirty(true);
  }

  async function onSave() {
    const lines = rows.filter((row) => row.description.trim());
    if (lines.some((row) => parse(row.quantity) <= 0)) {
      toast.error("Chaque ligne a besoin d'une quantité supérieure à zéro.");
      return;
    }
    try {
      await save.mutateAsync({
        id: detail.order.id,
        values: {
          ...purchaseOrderValues(detail.order),
          lines: lines.map((row) => ({
            id: row.id,
            productId: row.productId,
            description: row.description.trim(),
            unit: row.unit.trim() || null,
            quantity: parse(row.quantity),
            unitCost: parse(row.unitCost),
          })),
        },
      });
      setDirty(false);
      toast.success("Produits enregistrés.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer les produits.");
    }
  }

  const total = rows.reduce((sum, row) => sum + parse(row.quantity) * parse(row.unitCost), 0);
  const expected = detail.order.expectedSubtotal;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Produits</h2>
          <p className="text-sm text-muted-foreground">
            Ce qui est commandé. Une ligne déjà reçue ne peut pas être retirée.
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setRows((current) => [...current, blankRow()]);
                setDirty(true);
              }}
            >
              <Plus />
              Ajouter une ligne
            </Button>
            <Button type="button" onClick={() => void onSave()} disabled={save.isPending || !dirty}>
              {save.isPending ? <Spinner /> : <Save />}
              Enregistrer
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-3">
        {rows.map((row, index) => (
          <div key={row.key} className="rounded-lg border border-border bg-card p-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_5rem_6rem_7rem_auto] sm:items-end">
              <Field>
                <FieldLabel htmlFor={`line-desc-${row.key}`}>
                  Description
                  <RequiredMark />
                </FieldLabel>
                <Input
                  id={`line-desc-${row.key}`}
                  value={row.description}
                  disabled={!canEdit}
                  onChange={(event) => edit(row.key, { description: event.target.value })}
                  placeholder={ex("2x6x12 épinette traitée")}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`line-unit-${row.key}`}>Unité</FieldLabel>
                <Input
                  id={`line-unit-${row.key}`}
                  value={row.unit}
                  disabled={!canEdit}
                  onChange={(event) => edit(row.key, { unit: event.target.value })}
                  placeholder={ex("ch")}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`line-qty-${row.key}`}>
                  Quantité
                  <RequiredMark />
                </FieldLabel>
                <Input
                  id={`line-qty-${row.key}`}
                  inputMode="decimal"
                  value={row.quantity}
                  disabled={!canEdit}
                  onChange={(event) => edit(row.key, { quantity: event.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`line-cost-${row.key}`}>Coût unitaire</FieldLabel>
                <Input
                  id={`line-cost-${row.key}`}
                  inputMode="decimal"
                  value={row.unitCost}
                  disabled={!canEdit}
                  onChange={(event) => edit(row.key, { unitCost: event.target.value })}
                  placeholder={ex("18,45")}
                />
              </Field>
              {canEdit && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Retirer la ligne ${index + 1}`}
                  disabled={row.received > 0}
                  onClick={() => {
                    setRows((current) => current.filter((item) => item.key !== row.key));
                    setDirty(true);
                  }}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {formatAmount(parse(row.quantity) * parse(row.unitCost))}
              {row.received > 0 && ` · ${row.received.toLocaleString("fr-CA", { maximumFractionDigits: 3 })} déjà reçu`}
            </p>
          </div>
        ))}
      </div>

      <div className="text-right text-sm">
        <p className="font-medium text-foreground">
          Total avant taxes : <span className="tabular-nums">{formatAmount(total)}</span>
        </p>
        {expected != null && (
          <p className={Math.abs(expected - total) > 0.005 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>
            Sous-total attendu : <span className="tabular-nums">{formatAmount(expected)}</span>
          </p>
        )}
      </div>
    </div>
  );
}
