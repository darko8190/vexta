"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, ClipboardList, LayoutGrid, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ProductCatalogSheet } from "@/components/products/product-catalog-sheet";
import { PunchPanel } from "@/components/projects/detail/project-timesheets-section";
import { TaskPickerField } from "@/components/projects/detail/task-picker-field";
import { useWorkTask } from "@/hooks/use-work-task";
import { equipmentUnitLabels, useEquipmentListQuery } from "@/hooks/use-equipment";
import { useExpenseTypesQuery } from "@/hooks/use-expenses";
import { useProjectSettingsQuery } from "@/hooks/use-project-settings";
import { useMyPunchQuery, useTimesheetsQuery } from "@/hooks/use-timesheets";
import { api, ApiError } from "@/lib/api";
import type { AssignmentQuestion } from "@/lib/types";
import { cn } from "@/lib/utils";

type Outcome = "Termine" | "JeReviens" | "QuelquUnRevient";

interface MaterialRow {
  key: number;
  productId: string | null;
  description: string;
  unit: string | null;
  quantity: string;
}
interface EquipmentRow {
  key: number;
  equipmentId: string;
  quantity: string;
}
interface ExpenseRow {
  key: number;
  expenseTypeId: string;
  name: string;
  cost: string;
}

const outcomes: { value: Outcome; label: string }[] = [
  { value: "Termine", label: "Oui, le travail est terminé" },
  { value: "JeReviens", label: "Non, je vais revenir" },
  { value: "QuelquUnRevient", label: "Non, quelqu'un d'autre doit revenir" },
];

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function number(value: string) {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : NaN;
}

let nextKey = 1;

/** A yes / no question asked before its rows open. */
function YesNo({ id, question, value, onChange }: { id: string; question: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p id={id} className="text-sm font-medium text-foreground">
        {question}
      </p>
      <div role="radiogroup" aria-labelledby={id} className="flex gap-1">
        {[true, false].map((option) => (
          <Button
            key={String(option)}
            type="button"
            size="sm"
            role="radio"
            aria-checked={value === option}
            variant={value === option ? "default" : "outline"}
            onClick={() => onChange(option)}
          >
            {option ? "Oui" : "Non"}
          </Button>
        ))}
      </div>
    </div>
  );
}

/**
 * The work form of Paramètres › Projets › Assignations, as the employee fills it at the end of
 * the job: the hours (or the punch), what material, which equipment, what was spent, whether
 * the work is done, then the company's own questions. Each answer lands in its section.
 */
export function WorkReportSection({
  projectId,
  taskId,
  onSent,
  bare = false,
}: {
  projectId: string;
  taskId?: string;
  /** Called once the report is in: the panel it sits in closes. */
  onSent?: () => void;
  /** Inside the panel, which carries its own title: the heading here is dropped. */
  bare?: boolean;
}) {
  const queryClient = useQueryClient();
  const { data: settings, isLoading } = useProjectSettingsQuery();
  const punchMode = settings?.labourMode === "Punch";
  const { data: timesheets } = useTimesheetsQuery(projectId);
  const { data: myPunch } = useMyPunchQuery(projectId, punchMode);
  const { data: equipmentPage } = useEquipmentListQuery(1, "", 200);
  const { data: expenseTypes } = useExpenseTypesQuery();
  const questions = (settings?.questions ?? []).filter((question) => question.isActive);
  // On the whole project, the task comes first: everything below goes on it.
  const work = useWorkTask(projectId);
  const [pickedTask, setPickedTask] = useState<string | null | undefined>(undefined);
  const reportTask = taskId ?? (pickedTask === undefined ? work.defaultTaskId : pickedTask);

  const [date, setDate] = useState(today);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [usedMaterial, setUsedMaterial] = useState(false);
  const [materials, setMaterials] = useState<MaterialRow[]>([]);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [usedEquipment, setUsedEquipment] = useState(false);
  const [equipment, setEquipment] = useState<EquipmentRow[]>([]);
  const [spent, setSpent] = useState(false);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [note, setNote] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const submit = useMutation({
    mutationFn: (body: unknown) => api.post<{ lines: number; taskFinished: boolean }>(`projects/${projectId}/rapport-travail`, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects", projectId] });
      void queryClient.invalidateQueries({ queryKey: ["moi"] });
      void queryClient.invalidateQueries({ queryKey: ["timesheets"] });
    },
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  const punchOpen = punchMode && Boolean(myPunch);
  const punchedHere = (timesheets ?? []).some(
    (entry) => (entry.punchState ?? "Aucun") === "Aucun" && entry.startDate === date && (!reportTask || entry.projectTaskId === reportTask),
  );
  const equipmentList = equipmentPage?.items ?? [];

  function reset() {
    setStart("");
    setEnd("");
    setUsedMaterial(false);
    setMaterials([]);
    setUsedEquipment(false);
    setEquipment([]);
    setSpent(false);
    setExpenses([]);
    setOutcome(null);
    setNote("");
    setAnswers({});
  }

  async function send() {
    if (!outcome) {
      toast.error("Dites si le travail est terminé.");
      return;
    }
    if (!punchMode && (!start || !end)) {
      toast.error("Dites à quelle heure vous avez commencé et fini.");
      return;
    }
    const materialLines = usedMaterial
      ? materials.map((row) => ({ productId: row.productId, description: row.description || null, quantity: number(row.quantity) }))
      : [];
    const equipmentLines = usedEquipment
      ? equipment.map((row) => ({ equipmentId: row.equipmentId || null, name: null, quantity: number(row.quantity) }))
      : [];
    const expenseLines = spent
      ? expenses.map((row) => ({ expenseTypeId: row.expenseTypeId, name: row.name.trim(), cost: number(row.cost) }))
      : [];
    if ([...materialLines, ...equipmentLines].some((line) => !(line.quantity > 0))) {
      toast.error("Entrez une quantité pour chaque matériel et chaque équipement.");
      return;
    }
    if (equipmentLines.some((line) => !line.equipmentId)) {
      toast.error("Choisissez l'équipement utilisé.");
      return;
    }
    if (expenseLines.some((line) => !line.expenseTypeId || !line.name || !(line.cost > 0))) {
      toast.error("Pour chaque dépense, choisissez le type, décrivez-la et entrez le montant.");
      return;
    }

    try {
      const result = await submit.mutateAsync({
        projectTaskId: reportTask ?? null,
        date,
        startTime: punchMode ? null : start,
        endTime: punchMode ? null : end,
        hoursFromPunch: punchMode,
        materials: materialLines,
        equipment: equipmentLines,
        expenses: expenseLines,
        outcome,
        note: note.trim() || null,
        answers: questions.map((question) => ({ questionId: question.id, value: answers[question.id] ?? null })),
      });
      toast.success(result.taskFinished ? "Rapport enregistré. Le travail est terminé." : "Rapport enregistré.");
      reset();
      onSent?.();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Le rapport n'a pas pu être envoyé.");
    }
  }

  return (
    <div className="space-y-4">
      {!bare && (
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <ClipboardList className="size-4" />
            Rapport de travail
          </h2>
          <p className="text-sm text-muted-foreground">
            Répondez à la fin du travail : vos réponses vont dans les bonnes sections du projet.
          </p>
        </div>
      )}

      {!taskId && work.hasTasks && (
        <div className="rounded-lg border border-border bg-card p-4">
          <TaskPickerField
            id="report-task"
            projectId={projectId}
            value={reportTask ?? null}
            onChange={(next) => setPickedTask(next)}
          />
        </div>
      )}

      {punchMode && (
        <PunchPanel projectId={projectId} taskId={reportTask ?? null} entries={timesheets ?? []} />
      )}

      {punchOpen ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          Terminez votre punch : le reste du rapport s&apos;ouvrira ensuite.
        </p>
      ) : (
        <div className="space-y-5 rounded-lg border border-border bg-card p-4">
          {/* 1. Les heures */}
          <section className="space-y-2">
            <p className="text-sm font-medium text-foreground">
              {punchMode ? "Vos heures viennent de votre punch." : "Durant combien d'heures avez-vous travaillé ?"}
            </p>
            {punchMode && !punchedHere && (
              <p className="text-sm text-muted-foreground">Aucun punch terminé aujourd&apos;hui sur ce travail.</p>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="report-date">Date</FieldLabel>
                <Input id="report-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
              </Field>
              {!punchMode && (
                <>
                  <Field>
                    <FieldLabel htmlFor="report-start">
                      Début
                      <RequiredMark />
                    </FieldLabel>
                    <Input id="report-start" type="time" value={start} onChange={(event) => setStart(event.target.value)} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="report-end">
                      Fin
                      <RequiredMark />
                    </FieldLabel>
                    <Input id="report-end" type="time" value={end} onChange={(event) => setEnd(event.target.value)} />
                  </Field>
                </>
              )}
            </div>
          </section>

          {/* 2. Le matériel */}
          <section className="space-y-2 border-t border-border pt-4">
            <YesNo
              id="report-material"
              question="Avez-vous utilisé du matériel de l'inventaire ?"
              value={usedMaterial}
              onChange={(value) => {
                setUsedMaterial(value);
                // Straight to the catalogue: answering yes means there is something to pick.
                if (value && materials.length === 0) setCatalogOpen(true);
              }}
            />
            {usedMaterial && (
              <div className="space-y-2">
                {materials.map((row) => (
                  <div key={row.key} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-end gap-2">
                    <div className="min-w-0 pb-1.5">
                      <p className="truncate text-sm font-medium text-foreground">{row.description}</p>
                      {row.unit && <p className="text-xs text-muted-foreground">{row.unit}</p>}
                    </div>
                    <Field>
                      <FieldLabel htmlFor={`report-material-qty-${row.key}`}>
                        Quantité
                        <RequiredMark />
                      </FieldLabel>
                      <Input
                        id={`report-material-qty-${row.key}`}
                        inputMode="decimal"
                        value={row.quantity}
                        onChange={(event) =>
                          setMaterials((rows) => rows.map((item) => (item.key === row.key ? { ...item, quantity: event.target.value } : item)))
                        }
                      />
                    </Field>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Retirer ${row.description}`}
                      onClick={() => setMaterials((rows) => rows.filter((item) => item.key !== row.key))}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => setCatalogOpen(true)}>
                  <LayoutGrid />
                  {materials.length === 0 ? "Choisir dans le catalogue" : "Ajouter du matériel"}
                </Button>
              </div>
            )}
            <ProductCatalogSheet
              open={catalogOpen}
              onOpenChange={setCatalogOpen}
              hidePrices
              title="Matériel utilisé"
              // The same product twice is one line with both quantities, not two lines.
              onAdd={(product, quantity) =>
                setMaterials((rows) => {
                  const existing = rows.find((item) => item.productId === product.id);
                  if (existing) {
                    return rows.map((item) =>
                      item.key === existing.key ? { ...item, quantity: String((number(item.quantity) || 0) + quantity) } : item,
                    );
                  }
                  return [...rows, { key: nextKey++, productId: product.id, description: product.title, unit: product.unit, quantity: String(quantity) }];
                })
              }
            />
          </section>

          {/* 3. Les équipements */}
          <section className="space-y-2 border-t border-border pt-4">
            <YesNo
              id="report-equipment"
              question="Avez-vous utilisé un équipement ?"
              value={usedEquipment}
              onChange={(value) => {
                setUsedEquipment(value);
                if (value && equipment.length === 0) setEquipment([{ key: nextKey++, equipmentId: "", quantity: "" }]);
              }}
            />
            {usedEquipment && (
              <div className="space-y-2">
                {equipment.map((row) => {
                  const picked = equipmentList.find((item) => item.id === row.equipmentId);
                  return (
                    <div key={row.key} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto]">
                      <Field>
                        <FieldLabel htmlFor={`report-equipment-${row.key}`}>
                          Équipement
                          <RequiredMark />
                        </FieldLabel>
                        <Select
                          value={row.equipmentId}
                          onValueChange={(value: string | null) =>
                            setEquipment((rows) => rows.map((item) => (item.key === row.key ? { ...item, equipmentId: value ?? "" } : item)))
                          }
                        >
                          <SelectTrigger id={`report-equipment-${row.key}`} className="w-full">
                            <SelectValue>
                              {(value: string) => equipmentList.find((item) => item.id === value)?.name ?? "Choisir…"}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {equipmentList.map((item) => (
                              <SelectItem key={item.id} value={item.id}>
                                {item.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`report-equipment-qty-${row.key}`}>
                          Combien de temps ?{picked ? ` (${equipmentUnitLabels[picked.unit]}s)` : ""}
                          <RequiredMark />
                        </FieldLabel>
                        <Input
                          id={`report-equipment-qty-${row.key}`}
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={(event) =>
                            setEquipment((rows) => rows.map((item) => (item.key === row.key ? { ...item, quantity: event.target.value } : item)))
                          }
                        />
                      </Field>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Retirer cet équipement"
                        onClick={() => setEquipment((rows) => rows.filter((item) => item.key !== row.key))}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEquipment((rows) => [...rows, { key: nextKey++, equipmentId: "", quantity: "" }])}
                >
                  <Plus />
                  Ajouter un équipement
                </Button>
              </div>
            )}
          </section>

          {/* 4. Les dépenses */}
          <section className="space-y-2 border-t border-border pt-4">
            <YesNo
              id="report-expense"
              question="Avez-vous une dépense pour le projet, comme du matériel acheté ou de l'essence ?"
              value={spent}
              onChange={(value) => {
                setSpent(value);
                if (value && expenses.length === 0) setExpenses([{ key: nextKey++, expenseTypeId: "", name: "", cost: "" }]);
              }}
            />
            {spent && (
              <div className="space-y-2">
                {expenses.map((row) => (
                  <div key={row.key} className="grid items-end gap-2 sm:grid-cols-[12rem_minmax(0,1fr)_8rem_auto]">
                    <Field>
                      <FieldLabel htmlFor={`report-expense-type-${row.key}`}>
                        Type
                        <RequiredMark />
                      </FieldLabel>
                      <Select
                        value={row.expenseTypeId}
                        onValueChange={(value: string | null) =>
                          setExpenses((rows) => rows.map((item) => (item.key === row.key ? { ...item, expenseTypeId: value ?? "" } : item)))
                        }
                      >
                        <SelectTrigger id={`report-expense-type-${row.key}`} className="w-full">
                          <SelectValue>
                            {(value: string) => expenseTypes?.find((item) => item.id === value)?.name ?? "Choisir…"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {(expenseTypes ?? []).map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              {item.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`report-expense-name-${row.key}`}>
                        Description
                        <RequiredMark />
                      </FieldLabel>
                      <Input
                        id={`report-expense-name-${row.key}`}
                        maxLength={200}
                        value={row.name}
                        onChange={(event) =>
                          setExpenses((rows) => rows.map((item) => (item.key === row.key ? { ...item, name: event.target.value } : item)))
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`report-expense-cost-${row.key}`}>
                        Montant
                        <RequiredMark />
                      </FieldLabel>
                      <Input
                        id={`report-expense-cost-${row.key}`}
                        inputMode="decimal"
                        value={row.cost}
                        onChange={(event) =>
                          setExpenses((rows) => rows.map((item) => (item.key === row.key ? { ...item, cost: event.target.value } : item)))
                        }
                      />
                    </Field>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Retirer cette dépense"
                      onClick={() => setExpenses((rows) => rows.filter((item) => item.key !== row.key))}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setExpenses((rows) => [...rows, { key: nextKey++, expenseTypeId: "", name: "", cost: "" }])}
                >
                  <Plus />
                  Ajouter une dépense
                </Button>
              </div>
            )}
          </section>

          {/* 5. Les questions de l'entreprise */}
          {questions.length > 0 && (
            <section className="space-y-3 border-t border-border pt-4">
              {questions.map((question) => (
                <CustomQuestion
                  key={question.id}
                  question={question}
                  value={answers[question.id] ?? ""}
                  onChange={(value) => setAnswers((previous) => ({ ...previous, [question.id]: value }))}
                />
              ))}
            </section>
          )}

          {/* 6. Où en est le travail */}
          <section className="space-y-2 border-t border-border pt-4">
            <p id="report-outcome" className="text-sm font-medium text-foreground">
              Avez-vous terminé le travail ?
            </p>
            <div role="radiogroup" aria-labelledby="report-outcome" className="grid gap-2 sm:grid-cols-3">
              {outcomes.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={outcome === option.value}
                  onClick={() => setOutcome(option.value)}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    outcome === option.value ? "border-primary bg-primary/5 font-medium" : "border-border hover:bg-muted/40",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <Field>
              <FieldLabel htmlFor="report-note">Note</FieldLabel>
              <Textarea
                id="report-note"
                rows={3}
                maxLength={2000}
                value={note}
                placeholder={outcome && outcome !== "Termine" ? "Ce qui reste à faire" : undefined}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
          </section>

          <Button onClick={() => void send()} disabled={submit.isPending}>
            {submit.isPending ? <Spinner /> : <CircleCheck />}
            Enregistrer
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * The work form opened from a button on the job or the assignment, instead of a section of its
 * own: the employee reads the job, presses « Remplir mon temps et les matériaux », answers, and
 * the panel closes on Enregistrer.
 */
export function WorkReportSheet({
  open,
  onOpenChange,
  projectId,
  taskId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  taskId?: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>Mon temps et les matériaux</SheetTitle>
          <SheetDescription>
            Répondez à la fin du travail : vos réponses vont dans les bonnes sections du projet.
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4 pb-4">
          {open && <WorkReportSection projectId={projectId} taskId={taskId} bare onSent={() => onOpenChange(false)} />}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function CustomQuestion({ question, value, onChange }: { question: AssignmentQuestion; value: string; onChange: (value: string) => void }) {
  const id = `report-question-${question.id}`;
  const label = `${question.label}${question.isRequired ? " *" : ""}`;
  if (question.type === "OuiNon") {
    return <YesNo id={id} question={label} value={value === "oui"} onChange={(yes) => onChange(yes ? "oui" : "non")} />;
  }
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {question.type === "Nombre" ? (
        <Input id={id} inputMode="decimal" className="sm:w-40" value={value} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Textarea id={id} rows={2} value={value} onChange={(event) => onChange(event.target.value)} />
      )}
    </Field>
  );
}
