"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Repeat, Trash2 } from "lucide-react";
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
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import {
  type RecurringInvoice,
  recurrenceIntervals,
  recurrenceLabel,
  useDeleteRecurringInvoice,
  useRecurringInvoicesQuery,
  useSaveRecurringInvoice,
} from "@/hooks/use-recurring-invoices";
import { ApiError } from "@/lib/api";
import { dayIso, formatDateOnly, todayIso } from "@/lib/dates";

/**
 * « Rendre récurrente », a button in the invoice's header rather than a card of its own. Once
 * the invoice recurs, the same button says how often and opens the schedule, where it is
 * changed or stopped.
 */
export function InvoiceRecurrenceButton({ invoiceId, invoiceNumber }: { invoiceId: string; invoiceNumber: string }) {
  const { data, isLoading } = useRecurringInvoicesQuery(invoiceId);
  const [editing, setEditing] = useState(false);
  const recurrence = data?.[0];

  if (isLoading) return <Skeleton className="h-7 w-36" />;

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
        <Repeat />
        {recurrence ? (
          <>
            Récurrente · {recurrenceLabel(recurrence.intervalMonths).toLowerCase()}
            {!recurrence.isActive && <Badge variant="outline">Terminée</Badge>}
            {recurrence.lastProblem && <AlertTriangle className="text-destructive" />}
          </>
        ) : (
          "Rendre récurrente"
        )}
      </Button>
      {editing && (
        <RecurrenceDialog
          invoiceId={invoiceId}
          invoiceNumber={invoiceNumber}
          recurrence={recurrence}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

function RecurrenceFacts({ recurrence }: { recurrence: RecurringInvoice }) {
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Prochaine facture</dt>
          <dd className="text-foreground">
            {recurrence.isActive ? formatDateOnly(recurrence.nextIssueDate) : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Fin</dt>
          <dd className="text-foreground">
            {recurrence.endDate ? formatDateOnly(recurrence.endDate) : "Jusqu'à l'arrêt"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Dernière émise</dt>
          <dd className="text-foreground">
            {recurrence.lastInvoiceId && recurrence.lastInvoiceNumber ? (
              <Link
                href={`/factures/${recurrence.lastInvoiceId}`}
                className="font-mono text-xs underline-offset-4 hover:underline"
              >
                {recurrence.lastInvoiceNumber}
              </Link>
            ) : (
              "Aucune encore"
            )}
          </dd>
        </div>
      </dl>
      {recurrence.lastProblem && (
        <p className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {recurrence.lastProblem}
        </p>
      )}
    </div>
  );
}

export function RecurrenceDialog({
  invoiceId,
  invoiceNumber,
  recurrence,
  onClose,
}: {
  invoiceId: string;
  invoiceNumber: string;
  recurrence?: RecurringInvoice;
  onClose: () => void;
}) {
  const save = useSaveRecurringInvoice();
  const remove = useDeleteRecurringInvoice();
  const [stopping, setStopping] = useState(false);
  const [interval, setIntervalMonths] = useState(String(recurrence?.intervalMonths ?? 1));
  const [next, setNext] = useState(
    recurrence?.isActive && recurrence.nextIssueDate >= todayIso() ? recurrence.nextIssueDate : dayIso(30),
  );
  const [end, setEnd] = useState(recurrence?.endDate ?? "");
  const [autoSend, setAutoSend] = useState(recurrence?.autoSend ?? false);

  const nextValid = Boolean(next) && next >= todayIso();
  const endValid = !end || end >= next;

  async function submit() {
    try {
      await save.mutateAsync({
        id: recurrence?.id,
        values: {
          sourceInvoiceId: invoiceId,
          intervalMonths: Number(interval),
          nextIssueDate: next,
          endDate: end || null,
          autoSend,
        },
      });
      toast.success(recurrence ? "Récurrence enregistrée." : `La facture ${invoiceNumber} est maintenant récurrente.`);
      onClose();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer la récurrence.");
    }
  }

  async function stop() {
    if (!recurrence) return;
    try {
      await remove.mutateAsync(recurrence.id);
      toast.success("Récurrence arrêtée. Les factures déjà émises restent.");
      setStopping(false);
      onClose();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'arrêter la récurrence.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{recurrence ? "Modifier la récurrence" : `Rendre la facture ${invoiceNumber} récurrente`}</DialogTitle>
          <DialogDescription>
            À chaque période, une nouvelle facture reprend le client, les lignes et les taxes de
            celle-ci, avec son propre numéro et l&apos;échéance de vos paramètres.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-4">
          {recurrence && <RecurrenceFacts recurrence={recurrence} />}
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="recurrence-interval">Fréquence</FieldLabel>
                <Select value={interval} onValueChange={(value) => setIntervalMonths(value ?? "1")}>
                  <SelectTrigger id="recurrence-interval" className="w-full">
                    <SelectValue>{(value: string) => recurrenceLabel(Number(value))}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {recurrenceIntervals.map((months) => (
                      <SelectItem key={months} value={String(months)}>
                        {recurrenceLabel(months)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="recurrence-next">
                  Prochaine facture le
                  <RequiredMark />
                </FieldLabel>
                <Input
                  id="recurrence-next"
                  type="date"
                  min={todayIso()}
                  value={next}
                  onChange={(event) => setNext(event.target.value)}
                  aria-invalid={!nextValid}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="recurrence-end">Dernière facture au plus tard le</FieldLabel>
              <Input
                id="recurrence-end"
                type="date"
                min={next}
                value={end}
                onChange={(event) => setEnd(event.target.value)}
                aria-invalid={!endValid}
              />
              <FieldDescription>
                {endValid ? "Facultatif : laissez vide pour continuer jusqu'à ce que vous l'arrêtiez." : "La fin doit suivre la prochaine facture."}
              </FieldDescription>
            </Field>
            <Field>
              <div className="flex items-start gap-3">
                <Checkbox
                  id="recurrence-autosend"
                  checked={autoSend}
                  onCheckedChange={(checked) => setAutoSend(checked === true)}
                />
                <div className="space-y-1">
                  <FieldLabel htmlFor="recurrence-autosend" className="font-normal">
                    L&apos;envoyer au client automatiquement
                  </FieldLabel>
                  <FieldDescription>
                    Avec votre message habituel, le PDF et le paiement en ligne si vous l&apos;offrez.
                    Sinon, elle est créée en brouillon pour que vous la vérifiiez.
                  </FieldDescription>
                </div>
              </div>
            </Field>
          </FieldGroup>
        </div>

        <DialogFooter>
          <Button type="button" onClick={submit} disabled={save.isPending || !nextValid || !endValid}>
            {save.isPending && <Spinner />}
            {recurrence ? "Enregistrer" : "Rendre récurrente"}
          </Button>
          <DialogClose render={<Button type="button" variant="outline" />}>Annuler</DialogClose>
          {recurrence?.isActive && (
            <Button type="button" variant="ghost" className="text-destructive sm:mr-auto" onClick={() => setStopping(true)}>
              <Trash2 />
              Arrêter la récurrence
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
      <ConfirmDeleteDialog
        open={stopping}
        onOpenChange={setStopping}
        title="Arrêter la récurrence ?"
        description="Aucune nouvelle facture ne sera créée. Celles déjà émises restent comme elles sont."
        onConfirm={stop}
        pending={remove.isPending}
      />
    </Dialog>
  );
}
