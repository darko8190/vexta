"use client";

import { useState } from "react";
import { BadgeDollarSign, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { useAddWage, useDeleteWage, useWagesQuery } from "@/hooks/use-employee-file";
import { useWageClassificationsQuery } from "@/hooks/use-wage-classifications";
import { ApiError } from "@/lib/api";
import { formatDateOnly, todayIso } from "@/lib/dates";
import { wageKindLabels } from "@/lib/labels";
import { formatAmount } from "@/lib/money";
import { ex } from "@/lib/placeholders";
import type { EmployeeWage, SaveEmployeeWageValues, WageKind } from "@/lib/types";

const kinds = Object.keys(wageKindLabels) as WageKind[];

export interface WageDraft {
  effectiveOn: string;
  setEffectiveOn: (value: string) => void;
  kind: WageKind;
  setKind: (value: WageKind) => void;
  amount: string;
  setAmount: (value: string) => void;
  note: string;
  setNote: (value: string) => void;
  stepId: string | null;
  setStepId: (value: string | null) => void;
  classifications: ReturnType<typeof useWageClassificationsQuery>["data"];
  /** The values to send, or the message to show when something is missing. */
  check: () => { values: SaveEmployeeWageValues } | { error: string };
}

/** The fields of one rate, held together: the wage sheet and the new employee form both use them. */
export function useWageDraft(enabled: boolean): WageDraft {
  const [effectiveOn, setEffectiveOn] = useState(todayIso());
  const [kind, setKind] = useState<WageKind>("Horaire");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  // A classement: the company's scales from Paramètres, one step chosen.
  const { data: classifications } = useWageClassificationsQuery(enabled);
  const [stepId, setStepId] = useState<string | null>(null);

  function check(): { values: SaveEmployeeWageValues } | { error: string } {
    const step = classifications?.flatMap((item) => item.steps).find((item) => item.id === stepId);
    const value = amount.trim() ? Number(amount.replace(",", ".").replace(/\s/g, "")) : 0;

    if (!effectiveOn) return { error: "Indiquez la date à laquelle le taux entre en vigueur." };
    if (kind === "Classement") {
      if (!step) return { error: "Choisissez un classement et son échelon." };
      if (!Number.isFinite(value) || value < 0 || (value === 0 && !step.wage)) {
        return { error: "Cet échelon n'a pas de salaire : indiquez le taux horaire." };
      }
    } else if (!Number.isFinite(value) || value <= 0) {
      return { error: "Entrez un montant de salaire supérieur à zéro." };
    }

    return {
      values: {
        effectiveOn,
        kind,
        amount: value,
        note: note.trim() || null,
        classificationStepId: kind === "Classement" ? (step?.id ?? null) : null,
      },
    };
  }

  return {
    effectiveOn,
    setEffectiveOn,
    kind,
    setKind,
    amount,
    setAmount,
    note,
    setNote,
    stepId,
    setStepId,
    classifications,
    check,
  };
}

/** The fields of one rate. `idPrefix` keeps the ids apart when two forms are on the page. */
export function WageFields({ draft, idPrefix = "wage", showNote = true }: { draft: WageDraft; idPrefix?: string; showNote?: boolean }) {
  const { effectiveOn, setEffectiveOn, kind, setKind, amount, setAmount, note, setNote, stepId, setStepId, classifications } = draft;
  const step = classifications?.flatMap((item) => item.steps).find((item) => item.id === stepId);

  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-effective`}>
          En vigueur le
          <RequiredMark />
        </FieldLabel>
        <Input
          id={`${idPrefix}-effective`}
          type="date"
          value={effectiveOn}
          onChange={(event) => setEffectiveOn(event.target.value)}
        />
        <FieldDescription>
          Une date future est permise : le taux prend effet tout seul ce jour-là.
        </FieldDescription>
      </Field>

      <Field>
        <FieldLabel htmlFor={`${idPrefix}-kind`}>Type</FieldLabel>
        <Select value={kind} onValueChange={(value) => setKind((value ?? "Horaire") as WageKind)}>
          <SelectTrigger id={`${idPrefix}-kind`} className="w-full">
            <SelectValue>{(value: WageKind) => wageKindLabels[value]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {kinds.map((value) => (
              <SelectItem key={value} value={value}>
                {wageKindLabels[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {kind === "Classement" && (
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-step`}>
            Échelon
            <RequiredMark />
          </FieldLabel>
          <Select value={stepId} onValueChange={(value) => setStepId(value as string | null)}>
            <SelectTrigger id={`${idPrefix}-step`} className="w-full">
              <SelectValue placeholder="Choisir un échelon">
                {(value: string | null) => {
                  const owner = classifications?.find((item) => item.steps.some((candidate) => candidate.id === value));
                  const found = owner?.steps.find((item) => item.id === value);
                  return found
                    ? `${owner!.name} · ${found.name}${found.wage != null ? ` — ${formatAmount(found.wage)} / h` : ""}`
                    : "Choisir un échelon";
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(classifications ?? [])
                .filter((item) => item.steps.length > 0)
                .map((item) => (
                  <SelectGroup key={item.id}>
                    <SelectLabel>{item.name}</SelectLabel>
                    {item.steps.map((candidate) => (
                      <SelectItem key={candidate.id} value={candidate.id}>
                        {candidate.name}
                        {candidate.wage != null ? ` — ${formatAmount(candidate.wage)} / h` : ""}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
            </SelectContent>
          </Select>
          {classifications && classifications.every((item) => item.steps.length === 0) && (
            <FieldDescription>
              Aucun échelon : créez vos classements dans Paramètres › Taux › Classements.
            </FieldDescription>
          )}
        </Field>
      )}

      <Field>
        <FieldLabel htmlFor={`${idPrefix}-amount`}>
          {kind === "Annuel"
            ? "Montant par année"
            : kind === "Classement"
              ? "Montant par heure (optionnel)"
              : "Montant par heure"}
          {kind !== "Classement" && <RequiredMark />}
        </FieldLabel>
        <Input
          id={`${idPrefix}-amount`}
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          placeholder={
            kind === "Annuel"
              ? ex("68 000")
              : kind === "Classement" && step?.wage != null
                ? String(step.wage).replace(".", ",")
                : ex("32,50")
          }
        />
        {kind === "Classement" && (
          <FieldDescription>Laissé vide, c&apos;est le salaire de l&apos;échelon.</FieldDescription>
        )}
      </Field>

      {showNote && (
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-note`}>Raison</FieldLabel>
        <Input
          id={`${idPrefix}-note`}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={ex("Révision annuelle")}
        />
      </Field>
      )}
    </>
  );
}

function WageSheet({
  employeeId,
  open,
  onOpenChange,
}: {
  employeeId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const add = useAddWage(employeeId);
  const draft = useWageDraft(open);

  async function onSubmit() {
    const checked = draft.check();
    if ("error" in checked) {
      toast.error(checked.error);
      return;
    }

    try {
      await add.mutateAsync(checked.values);
      toast.success("Taux enregistré.");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer ce taux.");
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Nouveau taux</SheetTitle>
          <SheetDescription>
            Une augmentation est une nouvelle ligne, jamais une correction de l&apos;ancienne :
            c&apos;est ce qui permet d&apos;expliquer une paie de l&apos;an dernier.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4">
          <FieldGroup>
            <WageFields draft={draft} />
          </FieldGroup>
        </div>

        <SheetFooter>
          <Button type="button" onClick={onSubmit} disabled={add.isPending}>
            {add.isPending && <Spinner />}
            Enregistrer le taux
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/**
 * What this person is paid, and what they were paid before.
 *
 * A history rather than a field. Overwriting a rate makes last spring's hours cost what this
 * spring's do, and the invoice they were billed on stops adding up.
 */
export function WagesSection({ employeeId }: { employeeId: string }) {
  const { data, isLoading, isError, error, refetch } = useWagesQuery(employeeId);
  const remove = useDeleteWage(employeeId);

  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeWage | undefined>(undefined);

  async function confirmDelete() {
    if (!deleteTarget) return;

    try {
      await remove.mutateAsync(deleteTarget.id);
      toast.success("Taux retiré.");
      setDeleteTarget(undefined);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de retirer ce taux.");
    }
  }

  const addButton = (
    <Button onClick={() => setOpen(true)}>
      <Plus />
      Nouveau taux
    </Button>
  );

  const items = data ?? [];
  const current = items.find((wage) => wage.isCurrent);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Salaires</h2>
          <p className="text-sm text-muted-foreground">
            {current
              ? `Aujourd'hui : ${formatAmount(current.amount)} ${current.kind === "Annuel" ? "par année" : "de l'heure"}${current.classificationLabel ? ` (${current.classificationLabel})` : ""}.`
              : "Aucun taux en vigueur."}
          </p>
        </div>
        {addButton}
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : isError ? (
        <LoadErrorState
          error={error}
          title="Salaires indisponibles"
          fallback="L'historique des taux n'a pas pu être chargé."
          onRetry={() => refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={BadgeDollarSign}
          title="Aucun taux"
          description="Inscrivez le taux de départ. Chaque augmentation s'ajoutera par-dessus, sans effacer l'ancienne."
          action={addButton}
        />
      ) : (
        <ul className="space-y-2">
          {items.map((wage) => (
            <li
              key={wage.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium tabular-nums text-foreground">
                    {formatAmount(wage.amount)}
                  </span>
                  <Badge variant="secondary">{wageKindLabels[wage.kind]}</Badge>
                  {wage.classificationLabel && <Badge variant="outline">{wage.classificationLabel}</Badge>}
                  {wage.isCurrent && <Badge variant="default">En vigueur</Badge>}
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {[`Depuis le ${formatDateOnly(wage.effectiveOn)}`, wage.note].filter(Boolean).join(" · ")}
                </p>
              </div>

              <Button
                variant="ghost"
                size="icon"
                className="shrink-0"
                aria-label="Retirer ce taux"
                onClick={() => setDeleteTarget(wage)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <WageSheet key={String(open)} employeeId={employeeId} open={open} onOpenChange={setOpen} />

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => !next && setDeleteTarget(undefined)}
        title="Retirer ce taux ?"
        description="L'historique est ce qui explique une paie passée. Ne retirez une ligne que si elle a été saisie par erreur."
        onConfirm={confirmDelete}
        pending={remove.isPending}
      />
    </div>
  );
}
