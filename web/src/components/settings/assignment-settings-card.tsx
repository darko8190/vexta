"use client";

import { useEffect, useRef, useState } from "react";
import { ClipboardList, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import {
  useDeleteAssignmentQuestion,
  useProjectSettingsQuery,
  useSaveAssignmentMode,
  useSaveAssignmentQuestion,
} from "@/hooks/use-project-settings";
import { ApiError } from "@/lib/api";
import type {
  AssignmentEntryMode,
  AssignmentQuestion,
  AssignmentQuestionTarget,
  AssignmentQuestionType,
  AssignmentQuestionValues,
} from "@/lib/types";
import { cn } from "@/lib/utils";

function errorText(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

const modes: { mode: AssignmentEntryMode; title: string; meaning: string }[] = [
  {
    mode: "Libre",
    title: "Saisie libre",
    meaning: "L'employé entre lui-même ses heures, son matériel, ses équipements et ses dépenses, section par section.",
  },
  {
    mode: "Formulaire",
    title: "Formulaire de fin de travail",
    meaning:
      "L'employé répond à quelques questions : ses heures, le matériel, les équipements, ses dépenses, et si le travail est terminé. Les réponses vont dans les bonnes sections du projet.",
  },
];

export const questionTypeLabels: Record<AssignmentQuestionType, string> = {
  Texte: "Texte",
  Nombre: "Nombre",
  OuiNon: "Oui / Non",
};

export const questionTargetLabels: Record<AssignmentQuestionTarget, string> = {
  Notes: "Notes du projet",
  MainDoeuvre: "Main-d'œuvre (heures)",
  Materiaux: "Matériaux",
  Equipements: "Équipements",
  FraisSupplementaires: "Frais supplémentaires",
};

const blank: AssignmentQuestionValues = {
  label: "",
  type: "Nombre",
  target: "FraisSupplementaires",
  lineDescription: null,
  unitCost: null,
  unitPrice: 0,
  isRequired: false,
  isActive: true,
};

function valuesOf(question: AssignmentQuestion): AssignmentQuestionValues {
  return {
    label: question.label,
    type: question.type,
    target: question.target,
    lineDescription: question.lineDescription,
    unitCost: question.unitCost,
    unitPrice: question.unitPrice,
    isRequired: question.isRequired,
    isActive: question.isActive,
  };
}

/** Paramètres › Projets › Assignations: how the crew reports, and the company's own questions. */
export function AssignmentSettingsCard({
  startWith,
}: {
  /** In the guide: the mode a « Oui » means, applied when the step opens. Still changeable. */
  startWith?: AssignmentEntryMode;
} = {}) {
  const { data, isLoading } = useProjectSettingsQuery();
  const saveMode = useSaveAssignmentMode();
  const save = useSaveAssignmentQuestion();
  const remove = useDeleteAssignmentQuestion();
  const [edits, setEdits] = useState<Record<string, AssignmentQuestionValues>>({});
  const [draft, setDraft] = useState<AssignmentQuestionValues | null>(null);
  const [deleting, setDeleting] = useState<AssignmentQuestion | null>(null);

  const mode = data?.assignmentMode ?? "Libre";
  const questions = data?.questions ?? [];

  // Once per opening, so picking the other card afterwards sticks.
  const started = useRef(false);
  useEffect(() => {
    if (!startWith || started.current || !data) return;
    started.current = true;
    if (data.assignmentMode !== startWith) void choose(startWith);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startWith, data]);

  async function choose(next: AssignmentEntryMode) {
    if (next === mode) return;
    try {
      await saveMode.mutateAsync(next);
      toast.success(next === "Formulaire" ? "Les employés rempliront le formulaire de fin de travail." : "Les employés entrent leurs lignes librement.");
    } catch (error) {
      toast.error(errorText(error, "Impossible d'enregistrer ce choix."));
    }
  }

  async function commit(id: string | undefined, values: AssignmentQuestionValues) {
    if (!values.label.trim()) return;
    if (id) {
      const saved = questions.find((question) => question.id === id);
      if (saved && JSON.stringify(valuesOf(saved)) === JSON.stringify(values)) return;
    }
    try {
      await save.mutateAsync({ id, values });
      if (!id) {
        setDraft(null);
        toast.success("Question ajoutée.");
      }
    } catch (error) {
      toast.error(errorText(error, "Impossible d'enregistrer cette question."));
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast.success("Question retirée.");
      setDeleting(null);
    } catch (error) {
      toast.error(errorText(error, "Impossible de retirer cette question."));
    }
  }

  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="size-4" />
          Assignations
        </CardTitle>
        <CardDescription>Comment les employés rapportent leur travail sur un projet ou une tâche.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading ? (
          <Skeleton className="h-28 w-full" />
        ) : (
          <div role="radiogroup" aria-label="Rapport des employés" className="grid gap-2 sm:grid-cols-2">
            {modes.map((option) => {
              const selected = mode === option.mode;
              return (
                <button
                  key={option.mode}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={saveMode.isPending}
                  onClick={() => void choose(option.mode)}
                  className={cn(
                    "flex h-full flex-col gap-1.5 rounded-lg border px-3 py-3 text-left transition-colors",
                    "outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40",
                  )}
                >
                  <span className="text-sm font-medium text-foreground">{option.title}</span>
                  <span className="text-sm text-muted-foreground">{option.meaning}</span>
                </button>
              );
            })}
          </div>
        )}

        {mode === "Formulaire" && (
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Le formulaire</h3>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-muted-foreground">
                <li>
                  Combien d&apos;heures avez-vous travaillé ? (En mode punch, les heures viennent du punch : le formulaire
                  s&apos;ouvre quand l&apos;employé le termine.)
                </li>
                <li>Avez-vous utilisé du matériel de l&apos;inventaire ?</li>
                <li>Avez-vous utilisé un équipement ? Combien de temps ?</li>
                <li>Avez-vous une dépense pour le projet, comme du matériel acheté ou de l&apos;essence ?</li>
                <li>Avez-vous terminé le travail, ou vous ou quelqu&apos;un d&apos;autre devez revenir ?</li>
              </ol>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-foreground">Vos questions</h3>
              <p className="text-sm text-muted-foreground">
                Posées après les questions ci-dessus. Une réponse en nombre devient la quantité d&apos;une ligne dans la
                section choisie ; un « oui », une ligne de 1. Une réponse en texte va dans les notes du projet.
              </p>
            </div>

            {questions.map((question) => (
              <QuestionRow
                key={question.id}
                values={edits[question.id] ?? valuesOf(question)}
                onChange={(next) => setEdits((previous) => ({ ...previous, [question.id]: next }))}
                onCommit={(next) => void commit(question.id, next)}
                onRemove={() => setDeleting(question)}
              />
            ))}
            {draft && (
              <QuestionRow
                values={draft}
                onChange={setDraft}
                onCommit={(next) => void commit(undefined, next)}
                onRemove={() => setDraft(null)}
              />
            )}
            {questions.length === 0 && !draft && (
              <p className="text-sm text-muted-foreground">Aucune question à vous : le formulaire s&apos;arrête aux cinq questions de base.</p>
            )}
            <Button variant="outline" onClick={() => setDraft({ ...blank })} disabled={Boolean(draft)}>
              <Plus />
              Ajouter une question
            </Button>
          </div>
        )}
      </CardContent>

      <ConfirmDeleteDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Retirer cette question ?"
        description={`« ${deleting?.label ?? ""} » ne sera plus posée. Les réponses déjà données restent dans les projets.`}
        onConfirm={confirmDelete}
        pending={remove.isPending}
      />
    </Card>
  );
}

function QuestionRow({
  values,
  onChange,
  onCommit,
  onRemove,
}: {
  values: AssignmentQuestionValues;
  onChange: (next: AssignmentQuestionValues) => void;
  onCommit: (next: AssignmentQuestionValues) => void;
  onRemove: () => void;
}) {
  const change = (next: AssignmentQuestionValues) => {
    onChange(next);
    onCommit(next);
  };
  const toLine = values.type !== "Texte" && values.target !== "Notes";
  const labour = values.target === "MainDoeuvre";

  return (
    <div className="grid gap-3 rounded-lg border border-border p-3">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_140px_200px_auto]">
        <label className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            Question
            <RequiredMark />
          </span>
          <Input
            maxLength={300}
            placeholder="Combien de kilomètres avez-vous parcourus ?"
            value={values.label}
            onChange={(event) => onChange({ ...values, label: event.target.value })}
            onBlur={() => onCommit(values)}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Réponse</span>
          <Select
            value={values.type}
            onValueChange={(value) => {
              const type = (value ?? "Texte") as AssignmentQuestionType;
              change({ ...values, type, target: type === "Texte" ? "Notes" : values.target });
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue>{(value: AssignmentQuestionType) => questionTypeLabels[value]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(questionTypeLabels) as AssignmentQuestionType[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {questionTypeLabels[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Va dans</span>
          <Select
            value={values.target}
            disabled={values.type === "Texte"}
            onValueChange={(value) => change({ ...values, target: (value ?? "Notes") as AssignmentQuestionTarget })}
          >
            <SelectTrigger className="w-full">
              <SelectValue>{(value: AssignmentQuestionTarget) => questionTargetLabels[value]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(questionTargetLabels) as AssignmentQuestionTarget[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {questionTargetLabels[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <div className="flex items-end">
          <Button variant="ghost" size="icon" aria-label="Retirer la question" onClick={onRemove}>
            <Trash2 />
          </Button>
        </div>
      </div>

      {toLine && (
        <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_110px_110px]">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Description de la ligne</span>
            <Input
              maxLength={300}
              placeholder={values.label || "Kilométrage"}
              value={values.lineDescription ?? ""}
              onChange={(event) => onChange({ ...values, lineDescription: event.target.value || null })}
              onBlur={() => onCommit(values)}
            />
          </label>
          {!labour && (
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Coût unitaire</span>
              <Input
                inputMode="decimal"
                value={values.unitCost ?? ""}
                onChange={(event) => {
                  const parsed = Number(event.target.value.replace(",", "."));
                  onChange({ ...values, unitCost: event.target.value === "" || Number.isNaN(parsed) ? null : parsed });
                }}
                onBlur={() => onCommit(values)}
              />
            </label>
          )}
          <label className={cn("space-y-1", labour && "sm:col-span-2")}>
            <span className="text-xs font-medium text-muted-foreground">{labour ? "Taux horaire (0 = celui du projet)" : "Prix unitaire"}</span>
            <Input
              inputMode="decimal"
              value={values.unitPrice}
              onChange={(event) => {
                const parsed = Number(event.target.value.replace(",", "."));
                onChange({ ...values, unitPrice: Number.isNaN(parsed) ? 0 : parsed });
              }}
              onBlur={() => onCommit(values)}
            />
          </label>
        </div>
      )}

      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <Checkbox checked={values.isRequired} onCheckedChange={(checked) => change({ ...values, isRequired: checked === true })} />
          Obligatoire
        </label>
        <label className="flex items-center gap-2">
          <Checkbox checked={values.isActive} onCheckedChange={(checked) => change({ ...values, isActive: checked === true })} />
          Active
        </label>
      </div>
    </div>
  );
}
