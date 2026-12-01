"use client";

import { useRef, useState } from "react";
import { FileText, MoreHorizontal, Paperclip, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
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
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { rowOpenClassName, rowOpenProps } from "@/components/layout/row-open";
import { useUploadMedia } from "@/hooks/use-media";
import { useDeleteSupplierInvoice, useSaveSupplierInvoice, useSupplierInvoicesQuery } from "@/hooks/use-suppliers";
import { ApiError } from "@/lib/api";
import { formatDateOnly, todayIso } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { ex } from "@/lib/placeholders";
import type { SupplierInvoice } from "@/lib/types";
import { cn } from "@/lib/utils";

function amountText(value: number | null | undefined): string {
  return value == null ? "" : String(value).replace(".", ",");
}

function parseAmount(value: string): number | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const parsed = Number(trimmed.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : "invalid";
}

function InvoiceSheet({
  open,
  onOpenChange,
  invoice,
  supplierId,
  orderId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice?: SupplierInvoice;
  supplierId: string;
  orderId?: string;
}) {
  const save = useSaveSupplierInvoice();
  const upload = useUploadMedia();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  const [number, setNumber] = useState(invoice?.number ?? "");
  const [invoicedOn, setInvoicedOn] = useState(invoice?.invoicedOn ?? todayIso());
  const [dueOn, setDueOn] = useState(invoice?.dueOn ?? "");
  const [subtotal, setSubtotal] = useState(amountText(invoice?.subtotal));
  const [taxes, setTaxes] = useState(amountText(invoice?.taxes));
  const [paidOn, setPaidOn] = useState(invoice?.paidOn ?? "");
  const [note, setNote] = useState(invoice?.note ?? "");

  const sub = parseAmount(subtotal);
  const tax = parseAmount(taxes);

  async function onSubmit() {
    if (!number.trim()) {
      toast.error("Inscrivez le numéro de la facture.");
      return;
    }
    if (sub === "invalid" || tax === "invalid") {
      toast.error("Un montant s'écrit comme 1250 ou 1250,99.");
      return;
    }
    try {
      const mediaAssetId = file ? (await upload.mutateAsync(file)).id : (invoice?.mediaAssetId ?? null);
      await save.mutateAsync({
        id: invoice?.id ?? null,
        values: {
          supplierId,
          purchaseOrderId: invoice ? invoice.purchaseOrderId : (orderId ?? null),
          number: number.trim(),
          invoicedOn: invoicedOn || null,
          dueOn: dueOn || null,
          subtotal: sub,
          taxes: tax,
          paidOn: paidOn || null,
          mediaAssetId,
          note: note.trim() || null,
        },
      });
      toast.success(invoice ? "Facture enregistrée." : "Facture ajoutée.");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer cette facture.");
    }
  }

  const pending = save.isPending || upload.isPending;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{invoice ? `Facture ${invoice.number}` : "Nouvelle facture du fournisseur"}</SheetTitle>
          <SheetDescription>Ce que le fournisseur vous facture, et quand vous l&apos;avez payé.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="supplier-invoice-number">
                  Numéro
                  <RequiredMark />
                </FieldLabel>
                <Input id="supplier-invoice-number" value={number} onChange={(event) => setNumber(event.target.value)} placeholder={ex("F-20931")} />
              </Field>
              <Field>
                <FieldLabel htmlFor="supplier-invoice-date">Date de la facture</FieldLabel>
                <Input id="supplier-invoice-date" type="date" value={invoicedOn} onChange={(event) => setInvoicedOn(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="supplier-invoice-subtotal">Sous-total</FieldLabel>
                <Input id="supplier-invoice-subtotal" inputMode="decimal" value={subtotal} onChange={(event) => setSubtotal(event.target.value)} placeholder={ex("1 250,00")} />
              </Field>
              <Field>
                <FieldLabel htmlFor="supplier-invoice-taxes">Taxes</FieldLabel>
                <Input id="supplier-invoice-taxes" inputMode="decimal" value={taxes} onChange={(event) => setTaxes(event.target.value)} placeholder={ex("187,19")} />
              </Field>
              <Field>
                <FieldLabel htmlFor="supplier-invoice-due">Échéance</FieldLabel>
                <Input id="supplier-invoice-due" type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="supplier-invoice-paid">Payée le</FieldLabel>
                <Input id="supplier-invoice-paid" type="date" value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
                <FieldDescription>Vide tant qu&apos;elle n&apos;est pas payée.</FieldDescription>
              </Field>
            </div>
            <p className="text-right text-sm font-medium text-foreground">
              Total : <span className="tabular-nums">{formatAmount((sub === "invalid" ? 0 : sub) + (tax === "invalid" ? 0 : tax))}</span>
            </p>
            <Field>
              <FieldLabel>Fichier</FieldLabel>
              <input
                ref={fileInput}
                type="file"
                accept="application/pdf,image/*"
                className="hidden"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
              <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
                <Upload />
                {file || invoice?.fileName ? "Changer de fichier" : "Joindre la facture"}
              </Button>
              {(file || invoice?.fileName) && (
                <FieldDescription>{file?.name ?? invoice?.fileName}</FieldDescription>
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="supplier-invoice-note">Note</FieldLabel>
              <Textarea id="supplier-invoice-note" rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
            </Field>
          </FieldGroup>
        </div>
        <SheetFooter>
          <Button type="button" onClick={() => void onSubmit()} disabled={pending}>
            {pending && <Spinner />}
            {invoice ? "Enregistrer" : "Ajouter la facture"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/**
 * The bills a supplier sent: on a supplier's file, all of theirs; on an order's, the ones for
 * that order. Added from either place.
 */
export function SupplierInvoicesSection({
  supplierId,
  orderId,
  canEdit,
}: {
  supplierId: string;
  /** On an order's file: only that order's bills, and a new one is for that order. */
  orderId?: string;
  canEdit: boolean;
}) {
  const { data, isLoading, isError, error, refetch } = useSupplierInvoicesQuery(
    orderId ? { orderId } : { supplierId },
  );
  const remove = useDeleteSupplierInvoice();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierInvoice | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<SupplierInvoice | undefined>(undefined);

  const items = data ?? [];
  const unpaid = items.filter((invoice) => !invoice.paidOn).reduce((sum, invoice) => sum + invoice.total, 0);
  const today = todayIso();

  function open(invoice: SupplierInvoice | undefined) {
    setEditing(invoice);
    setFormOpen(true);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await remove.mutateAsync(deleteTarget.id);
      toast.success("Facture supprimée.");
      setDeleteTarget(undefined);
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Impossible de supprimer cette facture.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Factures</h2>
          <p className="text-sm text-muted-foreground">
            {unpaid > 0 ? `${formatAmount(unpaid)} reste à payer.` : "Ce que le fournisseur vous a facturé."}
          </p>
        </div>
        {canEdit && (
          <Button onClick={() => open(undefined)}>
            <Plus />
            Nouvelle facture
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : isError ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={FileText} title="Aucune facture" description="Les factures reçues du fournisseur se gardent ici, avec le PDF." />
      ) : (
        <ul className="space-y-2">
          {items.map((invoice) => {
            const late = !invoice.paidOn && invoice.dueOn !== null && invoice.dueOn < today;
            return (
              <li
                key={invoice.id}
                {...rowOpenProps(() => open(invoice), `Ouvrir la facture ${invoice.number}`)}
                className={cn("flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3", rowOpenClassName)}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{invoice.number}</span>
                    {invoice.paidOn ? (
                      <Badge variant="outline">Payée le {formatDateOnly(invoice.paidOn)}</Badge>
                    ) : late ? (
                      <Badge variant="destructive">En retard</Badge>
                    ) : (
                      <Badge variant="secondary">À payer</Badge>
                    )}
                    {invoice.fileName && <Paperclip className="size-3.5 text-muted-foreground" aria-label="Fichier joint" />}
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {formatDateOnly(invoice.invoicedOn)}
                    {invoice.dueOn && ` · échéance ${formatDateOnly(invoice.dueOn)}`}
                    {!orderId && invoice.orderNumber != null && ` · commande ${invoice.orderNumber}`}
                  </p>
                </div>
                <span className="font-medium tabular-nums text-foreground">{formatAmount(invoice.total)}</span>
                {canEdit && (
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions pour la facture ${invoice.number}`} />}>
                      <MoreHorizontal />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => open(invoice)}>
                        <Pencil />
                        Modifier
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(invoice)}>
                        <Trash2 />
                        Supprimer
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <InvoiceSheet
        key={`${editing?.id ?? "nouvelle"}-${formOpen}`}
        open={formOpen}
        onOpenChange={setFormOpen}
        invoice={editing}
        supplierId={supplierId}
        orderId={orderId}
      />
      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => !next && setDeleteTarget(undefined)}
        title="Supprimer cette facture ?"
        description={`La facture ${deleteTarget?.number ?? ""} sera supprimée. Le fichier reste dans votre bibliothèque.`}
        onConfirm={confirmDelete}
        pending={remove.isPending}
      />
    </div>
  );
}
