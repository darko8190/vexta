"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { EmployeeSelect } from "@/components/layout/employee-select";
import { Controller, useForm, useWatch } from "react-hook-form";
import * as z from "zod";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { dayIso, todayIso } from "@/lib/dates";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { AddressPicker } from "@/components/addresses/address-picker";
import { ClientAssetPicker } from "@/components/assets/client-asset-picker";
import { ClientPicker } from "@/components/clients/client-picker";
import { ContactPicker } from "@/components/clients/contact-picker";
import { ClientQuickView } from "@/components/clients/client-quick-view";
import { useClientAssetsQuery } from "@/hooks/use-client-assets";
import {
  useProjectTemplatesQuery,
  type ProjectTemplate,
  type ProjectTemplateLine,
} from "@/hooks/use-project-templates";
import { ProjectCategoryFields } from "@/components/projects/project-category-fields";
import { useWageClassificationsQuery } from "@/hooks/use-wage-classifications";
import { useProjectSettingsQuery } from "@/hooks/use-project-settings";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldDescription } from "@/components/ui/field";
import { useClientContactsQuery, useClientQuery } from "@/hooks/use-clients";
import { useCreateProject, useUpdateProject, type ProjectFormValues } from "@/hooks/use-projects";
import { projectStatusLabels } from "@/lib/labels";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import {
  formatProjectNumber,
  type PricePolicy,
  type ProjectRecord,
  type ProjectStatus,
  type RecurrenceUnit,
} from "@/lib/types";
import { formatDateOnly } from "@/lib/dates";
import { ex } from "@/lib/placeholders";

const statuses = Object.keys(projectStatusLabels) as ProjectStatus[];

/** Base UI needs a value for every item, and "" is not one. */
const NO_POLICY = "aucune";
const NO_CLASSIFICATION = "aucun";
const NO_PRIORITY = "aucune-priorite";

const RECURRENCE_UNITS: Record<RecurrenceUnit, string> = { Semaine: "semaine(s)", Mois: "mois", Annee: "année(s)" };

const formSchema = z
  .object({
  clientId: z.string().min(1, "Le client est requis."),
  contactId: z.string(),
  billingContactId: z.string(),
  recurring: z.boolean(),
  recurrenceEvery: z.string(),
  recurrenceUnit: z.custom<RecurrenceUnit>((v) => typeof v === "string" && v in RECURRENCE_UNITS),
  recurrenceEndDate: z.string(),
  templateId: z.string(),
  poNumber: z.string().trim().max(60, "60 caractères maximum.").optional().or(z.literal("")),
  clientAddressId: z.string().optional().or(z.literal("")),
  sameAddressAsClient: z.boolean(),
  siteAddressId: z.string().optional().or(z.literal("")),
  description: z.string().optional().or(z.literal("")),
  status: z.custom<ProjectStatus>((v) => typeof v === "string" && statuses.includes(v as ProjectStatus)),
  startDate: z.string().optional().or(z.literal("")),
  endDate: z.string().optional().or(z.literal("")),
  budget: z.string().optional().or(z.literal("")),
  isTaxExempt: z.boolean(),
  pricePolicyId: z.string().optional().or(z.literal("")),
  clientAssetId: z.string().optional().or(z.literal("")),
  categoryId: z.string(),
  subCategoryId: z.string(),
  wageClassificationId: z.string(),
  priorityId: z.string(),
  responsibleEmployeeId: z.string(),
  estimate: z.string(),
  estimateManual: z.string(),
})
  // Work somewhere else than the billing address has to say where: a crew sent to "not
  // there" is a phone call from the truck.
  .refine((v) => v.sameAddressAsClient || Boolean(v.siteAddressId), {
    message: "Indiquez l'adresse du projet, ou cochez que les travaux ont lieu à l'adresse du client.",
    path: ["siteAddressId"],
  })
  .refine((v) => !v.recurring || /^\d+$/.test(v.recurrenceEvery.trim()) && Number(v.recurrenceEvery) >= 1 && Number(v.recurrenceEvery) <= 99, {
    message: "Entre 1 et 99.",
    path: ["recurrenceEvery"],
  });

type FormValues = z.infer<typeof formSchema>;

/** A week. Long enough to be a plausible mandate, short enough that a wrong one gets corrected. */
const DEFAULT_DURATION_IN_DAYS = 7;

function toFormValues(
  project?: ProjectRecord,
  defaultClientId?: string,
  defaultClientAssetId?: string,
  defaultTemplateId?: string,
): FormValues {
  return {
    clientId: project?.clientId ?? defaultClientId ?? "",
    contactId: project?.contactId ?? "",
    billingContactId: project?.billingContactId ?? "",
    recurring: project?.recurrenceEvery != null,
    recurrenceEvery: String(project?.recurrenceEvery ?? 1),
    recurrenceUnit: project?.recurrenceUnit ?? "Mois",
    recurrenceEndDate: project?.recurrenceEndDate ?? "",
    templateId: project ? "" : (defaultTemplateId ?? ""),
    poNumber: project?.poNumber ?? "",
    clientAddressId: project?.clientAddress?.id ?? "",
    // A new project bills and works at the same place until someone says otherwise, which is
    // the common case and saves picking the same address twice.
    sameAddressAsClient: project?.sameAddressAsClient ?? true,
    siteAddressId: project?.siteAddress?.id ?? "",
    description: project?.description ?? "",
    status: project?.status ?? "AFaire",
    // A new job starts today and is pencilled in for a week: whoever opens this form is about
    // to do the work, not to decide when. An existing project keeps what it was given, blank
    // included — filling an empty date on an edit would quietly schedule an old job.
    startDate: project ? (project.startDate ?? "") : todayIso(),
    endDate: project ? (project.endDate ?? "") : dayIso(DEFAULT_DURATION_IN_DAYS),
    budget: project?.budget != null ? String(project.budget) : "",
    isTaxExempt: project?.isTaxExempt ?? false,
    pricePolicyId: project?.pricePolicyId ?? "",
    clientAssetId: project?.clientAssetId ?? defaultClientAssetId ?? "",
    categoryId: project?.categoryId ?? "",
    subCategoryId: project?.subCategoryId ?? "",
    wageClassificationId: project?.wageClassificationId ?? "",
    priorityId: project?.priorityId ?? "",
    responsibleEmployeeId: project?.responsibleEmployeeId ?? "",
    ...estimateValues(project?.estimatedHours),
  };
}

const ESTIMATES = [
  { value: "1", label: "Une heure (1 h)" },
  { value: "2", label: "Deux heures (2 h)" },
  { value: "4", label: "Une demi-journée (4 h)" },
  { value: "8", label: "Une journée complète (8 h)" },
];
const NO_ESTIMATE = "__aucun__";
const MANUAL_ESTIMATE = "manuel";

function estimateValues(hours: number | null | undefined) {
  if (hours == null) return { estimate: "", estimateManual: "" };
  if (ESTIMATES.some((item) => Number(item.value) === hours)) return { estimate: String(hours), estimateManual: "" };
  return { estimate: MANUAL_ESTIMATE, estimateManual: String(hours) };
}

function estimatedHours(values: { estimate: string; estimateManual: string }): number | null {
  if (!values.estimate) return null;
  const hours = Number((values.estimate === MANUAL_ESTIMATE ? values.estimateManual : values.estimate).replace(",", "."));
  return Number.isFinite(hours) && hours > 0 ? hours : null;
}

interface TaskLine {
  key: number;
  description: string;
  employeeId: string;
  /** Brought by a template. */
  estimatedHours?: number | null;
}

let nextTaskKey = 1;
const blankTask = (): TaskLine => ({ key: nextTaskKey++, description: "", employeeId: "" });

/** The task lines, one under the other: what fills the project's description. */
function taskText(lines: TaskLine[]) {
  return lines
    .map((line) => line.description.trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * The project exactly as it is stored, in the shape the save endpoint wants.
 *
 * Used to reopen a billed job: the API refuses an edit that touches anything but the status, so
 * reopening has to send back every other field unchanged rather than whatever happens to be in
 * the form at that moment.
 */
export function storedValues(project: ProjectRecord): ProjectFormValues {
  return {
    clientId: project.clientId,
    poNumber: project.poNumber,
    clientAddressId: project.clientAddress?.id ?? null,
    sameAddressAsClient: project.sameAddressAsClient,
    siteAddressId: project.siteAddress?.id ?? null,
    description: project.description ?? undefined,
    status: project.status,
    startDate: project.startDate,
    endDate: project.endDate,
    budget: project.budget,
    isTaxExempt: project.isTaxExempt,
    pricePolicyId: project.pricePolicyId,
    clientAssetId: project.clientAssetId,
    categoryId: project.categoryId,
    subCategoryId: project.subCategoryId,
    wageClassificationId: project.wageClassificationId,
    priorityId: project.priorityId ?? null,
    responsibleEmployeeId: project.responsibleEmployeeId ?? null,
    estimatedHours: project.estimatedHours ?? null,
    contactId: project.contactId,
    billingContactId: project.billingContactId,
    recurrenceEvery: project.recurrenceEvery,
    recurrenceUnit: project.recurrenceUnit,
    recurrenceEndDate: project.recurrenceEndDate,
  };
}

export function ProjectFormSheet({
  open,
  onOpenChange,
  project,
  defaultClientId,
  defaultClientAssetId,
  defaultTemplateId,
  paired = false,
}: {
  /**
   * The project's Détails tab: the sections one under the other, and inside each the fields that
   * belong together side by side, two by two. Four columns suit the wide creation sheet, not a
   * tab that shares the page with the amounts.
   */
  paired?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project?: ProjectRecord;
  defaultClientId?: string;
  /** Opened from an asset's file: the job is on that asset until somebody says otherwise. */
  defaultClientAssetId?: string;
  /** Opened from « Utiliser ce modèle »: the template is picked, the client is what is left. */
  defaultTemplateId?: string;
}) {
  const isEditing = Boolean(project);
  const router = useRouter();
  // In the Détails tab each section is one block, its heading shown, its fields in pairs. In the
  // sheet the pair wrappers vanish (contents) and the four columns stay as they were.
  const group = paired ? "" : "xl:px-6 xl:first:pl-0 xl:last:pr-0";
  const heading = paired
    ? "border-b border-border pb-2 text-sm font-semibold text-foreground"
    : "text-sm font-semibold text-foreground lg:sr-only";
  const pair = paired ? "grid items-start gap-5 sm:grid-cols-2 sm:gap-4" : "contents";
  const createProject = useCreateProject();
  const updateProject = useUpdateProject();

  // Set as soon as the box is touched, which is what stops the client's answer below from
  // overwriting a decision someone has just made about this job.
  const [exemptTouched, setExemptTouched] = useState(false);
  const [viewingClient, setViewingClient] = useState(false);
  // Only when creating: an existing project already has its lines.
  const { data: templates } = useProjectTemplatesQuery(open && !isEditing);
  // New project only: its tasks, typed above the description that they fill.
  const [tasks, setTasks] = useState<TaskLine[]>(() => [blankTask()]);
  const autoDescription = useRef("");
  const queryClient = useQueryClient();
  // The template whose tasks were put in the list above: the server must not add them twice.
  const [appliedTemplate, setAppliedTemplate] = useState<string | null>(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);

  /**
   * Picking a template fills the form with what it carries — category, priority, classification,
   * price policy, budget, estimated time, description and tasks — so they can be read and changed
   * before the project is created.
   */
  async function applyTemplate(id: string) {
    if (!id) {
      setAppliedTemplate(null);
      return;
    }
    setLoadingTemplate(true);
    try {
      const detail = await queryClient.fetchQuery({
        queryKey: ["modeles-projet", id],
        queryFn: () =>
          api.get<{ template: ProjectTemplate; lines: ProjectTemplateLine[] }>(`modeles-projet/${id}`),
      });
      const t = detail.template;
      const set = (name: keyof FormValues, value: string | null | undefined) => {
        if (value) form.setValue(name, value as never, { shouldDirty: true });
      };
      // These take the template's value, blank included: the project starts as the template is.
      const take = (name: keyof FormValues, value: string | null | undefined) =>
        form.setValue(name, (value ?? "") as never, { shouldDirty: true });
      take("categoryId", t.categoryId);
      take("subCategoryId", t.subCategoryId);
      take("priorityId", t.priorityId);
      take("wageClassificationId", t.wageClassificationId);
      take("budget", t.budget != null ? String(t.budget) : "");
      const estimate = estimateValues(t.estimatedHours);
      form.setValue("estimate", estimate.estimate, { shouldDirty: true });
      form.setValue("estimateManual", estimate.estimateManual, { shouldDirty: true });
      // These only when the template has one.
      set("pricePolicyId", t.pricePolicyId);
      set("responsibleEmployeeId", t.responsibleEmployeeId);
      const templateTasks = detail.lines
        .filter((line) => line.kind === "Tache")
        .map((line) => ({
          ...blankTask(),
          description: line.description,
          estimatedHours: line.quantity > 0 ? line.quantity : null,
        }));
      // The template's tasks and description replace what was there.
      setTasks(templateTasks.length > 0 ? templateTasks : [blankTask()]);
      const description = t.description?.trim() ? t.description : taskText(templateTasks);
      form.setValue("description", description, { shouldDirty: true });
      autoDescription.current = t.description?.trim() ? "" : description;
      setAppliedTemplate(id);
    } catch {
      toast.error("Le modèle n'a pas pu être lu. Ses lignes seront quand même copiées à la création.");
      setAppliedTemplate(null);
    } finally {
      setLoadingTemplate(false);
    }
  }

  function changeTasks(next: TaskLine[]) {
    setTasks(next);
    // The description follows the tasks as long as nobody has written over it.
    const current = form.getValues("description") ?? "";
    if (current === autoDescription.current || !current.trim()) {
      const text = taskText(next);
      form.setValue("description", text, { shouldDirty: true });
      autoDescription.current = text;
    }
  }

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toFormValues(project, defaultClientId, defaultClientAssetId, defaultTemplateId),
  });

  useEffect(() => {
    if (open) form.reset(toFormValues(project, defaultClientId, defaultClientAssetId, defaultTemplateId));
  }, [open, project, defaultClientId, defaultClientAssetId, defaultTemplateId, form]);

  // Opened from « Utiliser ce modèle »: the template fills the form straight away.
  useEffect(() => {
    if (!open || project || !defaultTemplateId) return;
    const timer = setTimeout(() => void applyTemplate(defaultTemplateId));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening, not on every keystroke
  }, [open, project, defaultTemplateId]);

  async function onSubmit(values: FormValues) {
    const payload: ProjectFormValues = {
      clientId: values.clientId,
      poNumber: values.poNumber?.trim() || null,
      clientAddressId: values.clientAddressId || null,
      sameAddressAsClient: values.sameAddressAsClient,
      siteAddressId: values.sameAddressAsClient ? null : values.siteAddressId || null,
      description: values.description || undefined,
      status: values.status,
      startDate: values.startDate || null,
      endDate: values.endDate || null,
      budget: values.budget ? Number(values.budget) : null,
      isTaxExempt: values.isTaxExempt,
      pricePolicyId: values.pricePolicyId || null,
      clientAssetId: values.clientAssetId || null,
      categoryId: values.categoryId || null,
      subCategoryId: values.categoryId ? values.subCategoryId || null : null,
      wageClassificationId: values.wageClassificationId || null,
      priorityId: values.priorityId || null,
      responsibleEmployeeId: values.responsibleEmployeeId || null,
      estimatedHours: estimatedHours(values),
      tasks: isEditing
        ? undefined
        : tasks
            .filter((line) => line.description.trim())
            .map((line) => ({
              description: line.description.trim(),
              employeeId: line.employeeId || null,
              estimatedHours: line.estimatedHours ?? null,
            })),
      templateTasksIncluded: !isEditing && Boolean(values.templateId) && appliedTemplate === values.templateId,
      contactId: values.contactId || null,
      billingContactId: values.billingContactId || null,
      recurrenceEvery: values.recurring ? Number(values.recurrenceEvery) : null,
      recurrenceUnit: values.recurrenceUnit,
      recurrenceEndDate: values.recurring ? values.recurrenceEndDate || null : null,
      templateId: isEditing ? null : values.templateId || null,
    };

    try {
      if (isEditing && project) {
        await updateProject.mutateAsync({ id: project.id, values: payload });
        toast.success("Projet mis à jour.");
        onOpenChange(false);
      } else {
        const created = await createProject.mutateAsync(payload);
        toast.success("Projet créé.");
        onOpenChange(false);
        // Straight to its page: a new job is created to be worked on, and the next thing
        // anybody does is add its tasks, its hours or its materials.
        router.push(`/projets/${created.id}`);
      }
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer le projet.");
    }
  }

  const pending = createProject.isPending || updateProject.isPending;

  // Billed is a lock, not just a label: the materials, the hours and the expenses behind the
  // job are the figures the client was charged from, and the invoice is the document that will
  // be quoted back at the company. The way out is one deliberate button rather than a status
  // dropdown somebody can nudge by accident.
  const billed = isEditing && project?.status === "Facture";

  async function reopen() {
    if (!project) return;

    try {
      await updateProject.mutateAsync({
        id: project.id,
        values: { ...storedValues(project), status: "AFacturer" },
      });
      toast.success("Projet rouvert. Vous pouvez le modifier.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de rouvrir le projet.");
    }
  }

  // useWatch rather than form.watch: the React Compiler lint refuses a subscription read during
  // render, and the repo already follows this convention elsewhere.
  const clientId = useWatch({ control: form.control, name: "clientId" });
  const sameAddress = useWatch({ control: form.control, name: "sameAddressAsClient" });
  const categoryId = useWatch({ control: form.control, name: "categoryId" });
  const subCategoryId = useWatch({ control: form.control, name: "subCategoryId" });
  const { data: classifications, isLoading: classificationsLoading } = useWageClassificationsQuery();
  // A new project starts on the company's default classification, still changeable.
  const defaultClassificationId = classifications?.find((item) => item.isDefault)?.id;
  useEffect(() => {
    if (!open || project || !defaultClassificationId) return;
    if (!form.getValues("wageClassificationId")) form.setValue("wageClassificationId", defaultClassificationId);
  }, [open, project, defaultClassificationId, form]);
  const { data: projectSettings } = useProjectSettingsQuery();
  const priorities = projectSettings?.priorities ?? [];

  // Shares its cache with the settings screen that manages them; this form only reads.
  const { data: policies } = useQuery({
    queryKey: ["price-policies"],
    queryFn: () => api.get<PricePolicy[]>("price-policies"),
  });
  // A new project starts on the company's default policy, shown by name and still changeable.
  const defaultPolicyId = policies?.find((policy) => policy.isDefault)?.id;
  useEffect(() => {
    if (!open || project || !defaultPolicyId) return;
    if (!form.getValues("pricePolicyId")) form.setValue("pricePolicyId", defaultPolicyId);
  }, [open, project, defaultPolicyId, form]);

  const { data: clientRecord } = useClientQuery(clientId || undefined);
  const { data: clientContacts } = useClientContactsQuery(clientId);
  // Only while creating: an existing project owns its own answer, and re-reading the client's
  // would quietly change the tax on a job that has already been invoiced.
  const pickedClient = isEditing ? undefined : clientRecord;
  const recurring = useWatch({ control: form.control, name: "recurring" });
  const estimate = useWatch({ control: form.control, name: "estimate" });

  useEffect(() => {
    if (isEditing || exemptTouched || !pickedClient) return;
    form.setValue("isTaxExempt", pickedClient.isTaxExempt);
  }, [isEditing, exemptTouched, pickedClient, form]);

  // The client whose contacts and address were last filled in. An edited project starts as
  // already filled: its blanks were left blank by somebody, and are not this form's to fill.
  const filledFor = useRef<string | null>(project?.clientId ?? null);

  /**
   * Picking a client fills in who and where from their file: their first contact for the job,
   * their billing contact (or that same person) for the invoices, their main address. Only
   * into empty fields, and once per client, so nothing a person chose is overwritten.
   */
  useEffect(() => {
    if (!open || !clientId || filledFor.current === clientId) return;
    if (!clientRecord || clientRecord.id !== clientId || !clientContacts) return;
    filledFor.current = clientId;

    const first = clientContacts[0]?.id ?? "";
    const billing = clientContacts.some((c) => c.id === clientRecord.billingContactId)
      ? (clientRecord.billingContactId ?? "")
      : first;
    if (!form.getValues("contactId")) form.setValue("contactId", first);
    if (!form.getValues("billingContactId")) form.setValue("billingContactId", billing);
    if (!form.getValues("clientAddressId") && clientRecord.primaryAddress?.id) {
      form.setValue("clientAddressId", clientRecord.primaryAddress.id);
    }
  }, [open, clientId, clientRecord, clientContacts, form]);

  /**
   * An asset with an address is where the work is: picking it makes that address the project's.
   * Once per asset picked, so an address chosen afterwards stays; an edited project starts with
   * its asset already applied, so its saved address is not replaced on opening.
   */
  const clientAssetId = useWatch({ control: form.control, name: "clientAssetId" });
  const { data: clientAssets } = useClientAssetsQuery(clientId || undefined);
  const assetApplied = useRef<string | null>(project?.clientAssetId ?? null);
  useEffect(() => {
    if (!open || !clientAssetId || assetApplied.current === clientAssetId) return;
    const asset = clientAssets?.find((item) => item.id === clientAssetId);
    if (!asset) return;
    assetApplied.current = clientAssetId;
    if (!asset.addressId) return;
    if (asset.addressId === form.getValues("clientAddressId")) {
      form.setValue("sameAddressAsClient", true, { shouldDirty: true });
      form.setValue("siteAddressId", "", { shouldDirty: true });
    } else {
      form.setValue("sameAddressAsClient", false, { shouldDirty: true });
      form.setValue("siteAddressId", asset.addressId, { shouldDirty: true });
    }
  }, [open, clientAssetId, clientAssets, form]);

  // One copy, placed by the layout: beside the classification in pairs, after the tax box otherwise.
  const policyField = (
            <fieldset disabled={billed} className="contents">
            <Controller
              name="pricePolicyId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-policy">Politique de prix</FieldLabel>
                  <Select
                    value={field.value || null}
                    onValueChange={(value) => field.onChange(value === NO_POLICY ? "" : (value ?? ""))}
                  >
                    <SelectTrigger id="project-policy" className="w-full">
                      <SelectValue>
                        {(value: string) =>
                          !value
                            ? "Politique par défaut"
                            : (policies?.find((policy) => policy.id === value)?.name ?? "Chargement…")
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_POLICY}>Politique par défaut</SelectItem>
                      {(policies ?? []).map((policy) => (
                        <SelectItem key={policy.id} value={policy.id}>
                          {policy.name} — {policy.kind === "Produit" ? "prix du produit" : `${policy.marginPercent} %`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    La marge appliquée aux matériaux et aux équipements de ce projet.
                  </FieldDescription>
                </Field>
              )}
            />
            </fieldset>
  );

  return (
    <Sheet
      open={open}
      // Cleared as the panel closes rather than as it opens: the same reset, but in an event
      // handler, where the React Compiler lint can see it is not a render-time cascade.
      onOpenChange={(next) => {
        if (!next) {
          setExemptTouched(false);
          setTasks([blankTask()]);
          autoDescription.current = "";
          filledFor.current = project?.clientId ?? null;
          assetApplied.current = project?.clientAssetId ?? null;
        }
        onOpenChange(next);
      }}
    >
      <SheetContent wide>
        <SheetHeader>
          <SheetTitle>{isEditing ? "Modifier le projet" : "Nouveau projet"}</SheetTitle>
          <SheetDescription>
            {isEditing && project
              ? `Numéro ${formatProjectNumber(project.number)} — attribué automatiquement et jamais réutilisé.`
              : "Le numéro est attribué automatiquement à la création."}
          </SheetDescription>
        </SheetHeader>

        {billed && (
          <Alert className="mx-4">
            <AlertTitle>Projet facturé</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>
                Sa facture est partie : le client, le budget, la politique de prix et la case
                non taxable sont figés, comme ses matériaux, ses heures et ses dépenses. Les
                dates, la description et les adresses restent corrigeables. Rouvrez le projet
                pour toucher aux montants.
              </p>
              <Button type="button" size="sm" variant="outline" onClick={reopen} disabled={pending}>
                {pending && <Spinner />}
                Rouvrir le projet
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <form
          id="project-form"
          className="flex-1 overflow-y-auto px-4"
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
        >
          <div className={paired ? "space-y-8" : "grid gap-8 lg:grid-cols-2 lg:gap-6 xl:grid-cols-4 xl:gap-0 xl:divide-x xl:divide-border"}>
            <FieldGroup className={group}>
              <h3 className={heading}>Client et lieu</h3>
            <div className={pair}>
            <fieldset disabled={billed} className="contents">
            <Controller
              name="clientId"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="project-client">
                      Client
                      <RequiredMark />
                    </FieldLabel>
                    {field.value && (
                      <Button type="button" variant="ghost" size="xs" onClick={() => setViewingClient(true)}>
                        <UserRound />
                        Fiche du client
                      </Button>
                    )}
                  </div>
                  <ClientPicker
                    id="project-client"
                    value={field.value}
                    onChange={(next) => {
                      field.onChange(next);
                      // The addresses belonged to the client being replaced. Keeping them would
                      // submit another client's address, which the server refuses — and if it
                      // did not, it would print the wrong street on the invoice.
                      form.setValue("clientAddressId", "");
                      form.setValue("siteAddressId", "");
                      // The contacts too, for the same reason; the new client's are filled in.
                      form.setValue("contactId", "");
                      form.setValue("billingContactId", "");
                      // The asset belonged to the client being replaced. The server refuses
                      // another client's asset, and if it did not, this job would carry
                      // somebody else's truck on its paperwork.
                      form.setValue("clientAssetId", "");
                    }}
                    invalid={fieldState.invalid}
                  />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            </fieldset>
            <Controller
              name="contactId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-contact">Contact du projet</FieldLabel>
                  <ContactPicker id="project-contact" clientId={clientId} value={field.value} onChange={field.onChange} />
                  <FieldDescription>La personne à joindre pour les travaux.</FieldDescription>
                </Field>
              )}
            />
            </div>
            <div className={pair}>
            <Controller
              name="billingContactId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-billing-contact">Contact de facturation</FieldLabel>
                  <ContactPicker
                    id="project-billing-contact"
                    clientId={clientId}
                    value={field.value}
                    onChange={field.onChange}
                  />
                  <FieldDescription>À qui vont les factures de ce projet.</FieldDescription>
                </Field>
              )}
            />
            <Controller
              name="clientAssetId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-asset">Actif</FieldLabel>
                  <ClientAssetPicker
                    id="project-asset"
                    clientId={clientId}
                    value={field.value ?? ""}
                    onChange={field.onChange}
                  />
                  <FieldDescription>
                    Ce sur quoi vous travaillez : le véhicule, le bâtiment, l&apos;appareil. Si
                    le client ne l&apos;a pas encore, ajoutez-le d&apos;ici.
                  </FieldDescription>
                </Field>
              )}
            />
            </div>
            <div className={pair}>
            <Controller
              name="clientAddressId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-client-address">Adresse du client</FieldLabel>
                  <AddressPicker
                    id="project-client-address"
                    clientId={clientId}
                    value={field.value ?? ""}
                    onChange={field.onChange}
                  />
                  <FieldDescription>Celle qui apparaît sur la facture.</FieldDescription>
                </Field>
              )}
            />
            <Controller
              name="sameAddressAsClient"
              control={form.control}
              render={({ field }) => (
                <Field orientation="horizontal" className={paired ? "sm:pt-8" : undefined}>
                  <Checkbox
                    id="project-same-address"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                  <FieldLabel htmlFor="project-same-address" className="font-normal">
                    Les travaux ont lieu à cette adresse
                  </FieldLabel>
                </Field>
              )}
            />
            </div>
            {/* Only asked for when it differs. Showing it always would invite the same address
                to be entered twice, and a copy goes stale the moment the client moves. */}
            {!sameAddress && (
              <div className={pair}>
              <Controller
                name="siteAddressId"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="project-site-address">
                      Adresse du projet
                      <RequiredMark />
                    </FieldLabel>
                    <AddressPicker
                      id="project-site-address"
                      clientId={clientId}
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      invalid={fieldState.invalid}
                      placeholder="Rechercher le lieu des travaux…"
                    />
                    {fieldState.invalid ? (
                      <FieldError errors={[fieldState.error]} />
                    ) : (
                      <FieldDescription>Où le travail se fait, quand ce n&apos;est pas là où va la facture.</FieldDescription>
                    )}
                  </Field>
                )}
              />
              </div>
            )}
            </FieldGroup>
            <FieldGroup className={group}>
              <h3 className={heading}>Projet</h3>
            <div className={pair}>
            <Controller
              name="poNumber"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="project-po">Numéro de PO</FieldLabel>
                  <Input {...field} id="project-po" placeholder={ex("PO-4471")} aria-invalid={fieldState.invalid} />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    <FieldDescription>Le bon de commande du client, repris sur ses factures.</FieldDescription>
                  )}
                </Field>
              )}
            />
            </div>
            {/* One above the other on a phone: two date fields do not fit side by side there. */}
            <div className={paired ? "grid gap-4 min-[420px]:grid-cols-2" : "grid gap-3 min-[420px]:grid-cols-2"}>
              <Controller
                name="startDate"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="project-start">Date de début</FieldLabel>
                    <Input {...field} id="project-start" type="date" />
                  </Field>
                )}
              />
              <Controller
                name="endDate"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="project-end">Date de fin</FieldLabel>
                    <Input {...field} id="project-end" type="date" />
                  </Field>
                )}
              />
            </div>
            {!isEditing && templates && templates.length > 0 && (
              <Controller
                name="templateId"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="project-template">Partir d&apos;un modèle</FieldLabel>
                    <Select
                      value={field.value || "aucun"}
                      onValueChange={(value) => {
                        const id = value === "aucun" ? "" : (value ?? "");
                        field.onChange(id);
                        void applyTemplate(id);
                      }}
                    >
                      <SelectTrigger id="project-template" className="w-full">
                        <SelectValue>
                          {(value: string) =>
                            value === "aucun" ? "Aucun, un projet vide" : (templates.find((t) => t.id === value)?.name ?? "")
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="aucun">Aucun, un projet vide</SelectItem>
                        {templates.map((template) => (
                          <SelectItem key={template.id} value={template.id}>
                            {template.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldDescription>
                      {loadingTemplate
                        ? "Lecture du modèle…"
                        : "Sa catégorie, ses réglages et ses tâches remplissent ce formulaire ; ses matériaux, équipements, assemblages et frais sont copiés à la création."}
                    </FieldDescription>
                  </Field>
                )}
              />
            )}
            <ProjectCategoryFields
              categoryId={categoryId}
              subCategoryId={subCategoryId}
              onCategoryChange={(id) => form.setValue("categoryId", id, { shouldDirty: true })}
              onSubCategoryChange={(id) => form.setValue("subCategoryId", id, { shouldDirty: true })}
            />
            <div className={pair}>
            <Controller
              name="status"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-status">Statut</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="project-status" className="w-full">
                      {/* The trigger shows whatever is in the field until the list has been
                          opened once, and what is in the field is the stored name: "EnCours".
                          Formatting it here is what makes the closed select readable. */}
                      <SelectValue>{(status: ProjectStatus) => projectStatusLabels[status]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {statuses.map((status) => (
                        <SelectItem key={status} value={status}>
                          {projectStatusLabels[status]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            />
            <Controller
              name="priorityId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-priority">Priorité</FieldLabel>
                  <Select
                    value={field.value || NO_PRIORITY}
                    onValueChange={(value: string | null) => field.onChange(!value || value === NO_PRIORITY ? "" : value)}
                  >
                    <SelectTrigger id="project-priority" className="w-full">
                      <SelectValue>
                        {(value: string) =>
                          !value || value === NO_PRIORITY
                            ? "Aucune priorité"
                            : (priorities.find((item) => item.id === value)?.name ?? project?.priorityName ?? "Chargement…")
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_PRIORITY}>Aucune priorité</SelectItem>
                      {priorities.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>La liste se modifie dans Paramètres › Projets.</FieldDescription>
                </Field>
              )}
            />
            </div>
            </FieldGroup>
            <FieldGroup className={group}>
              <h3 className={heading}>Coûts et réglages</h3>
            <div className={pair}>
            <Controller
              name="estimate"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-estimate">Temps estimé</FieldLabel>
                  <Select
                    value={field.value || NO_ESTIMATE}
                    onValueChange={(value: string | null) => field.onChange(!value || value === NO_ESTIMATE ? "" : value)}
                  >
                    <SelectTrigger id="project-estimate" className="w-full">
                      <SelectValue>
                        {(value: string) =>
                          !value || value === NO_ESTIMATE
                            ? "Non estimé"
                            : value === MANUAL_ESTIMATE
                              ? "Choisir manuellement"
                              : (ESTIMATES.find((item) => item.value === value)?.label ?? value)
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_ESTIMATE}>Non estimé</SelectItem>
                      {ESTIMATES.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                      <SelectItem value={MANUAL_ESTIMATE}>Choisir manuellement</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            />
            {estimate === MANUAL_ESTIMATE && (
              <Controller
                name="estimateManual"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="project-estimate-hours">Heures estimées</FieldLabel>
                    <Input {...field} id="project-estimate-hours" type="number" inputMode="decimal" min="0" step="0.25" />
                  </Field>
                )}
              />
            )}
            <fieldset disabled={billed} className="contents">
            <Controller
              name="budget"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-budget">Budget ($)</FieldLabel>
                  <Input {...field} id="project-budget" type="number" step="0.01" min="0" />
                </Field>
              )}
            />
            </fieldset>
            </div>
            <div className={pair}>
            <Controller
              name="wageClassificationId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-classification">Classement</FieldLabel>
                  <Select
                    value={field.value || null}
                    onValueChange={(value: string | null) =>
                      field.onChange(!value || value === NO_CLASSIFICATION ? "" : value)
                    }
                  >
                    <SelectTrigger id="project-classification" className="w-full">
                      <SelectValue>
                        {(value: string) =>
                          !value
                            ? classificationsLoading
                              ? "Chargement…"
                              : "Aucun classement"
                            : (classifications?.find((item) => item.id === value)?.name ?? "Chargement…")
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_CLASSIFICATION}>Aucun classement</SelectItem>
                      {(classifications ?? []).map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                          {item.steps.length > 0 && (
                            <span className="text-muted-foreground">
                              {" "}
                              — {item.steps.length} échelon{item.steps.length > 1 ? "s" : ""}
                            </span>
                          )}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    {classifications && classifications.length === 0
                      ? "Aucun classement encore : ils se créent dans Paramètres → Taux."
                      : "Les taux du secteur de ce projet. Ils se gèrent dans Paramètres → Taux."}
                  </FieldDescription>
                </Field>
              )}
            />
            {/* Beside the classification in the Détails tab; after the tax box in the sheet. */}
            {paired && policyField}
            </div>
            <fieldset disabled={billed} className="contents">
            <Controller
              name="isTaxExempt"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <div className="flex items-center gap-3">
                    <Checkbox
                      id="project-tax-exempt"
                      checked={field.value}
                      onCheckedChange={(checked) => {
                        setExemptTouched(true);
                        field.onChange(checked === true);
                      }}
                    />
                    <FieldLabel htmlFor="project-tax-exempt" className="font-normal">
                      Projet non taxable
                    </FieldLabel>
                  </div>
                  <FieldDescription>
                    {!isEditing && pickedClient?.isTaxExempt && !exemptTouched
                      ? `Coché parce que ${pickedClient.name} est non taxable.`
                      : "Aucune taxe sur les factures de ce projet."}
                  </FieldDescription>
                </Field>
              )}
            />
            </fieldset>
            {!paired && policyField}
            <div className="space-y-3 rounded-lg border border-border p-3">
              <Controller
                name="recurring"
                control={form.control}
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <Checkbox
                      id="project-recurring"
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                    <FieldLabel htmlFor="project-recurring" className="font-normal">
                      Projet récurrent
                    </FieldLabel>
                  </Field>
                )}
              />
              {recurring && (
                <>
                  <div className="grid grid-cols-[5rem_1fr] items-end gap-2">
                    <Controller
                      name="recurrenceEvery"
                      control={form.control}
                      render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <FieldLabel htmlFor="project-recurrence-every">Tous les</FieldLabel>
                          <Input
                            {...field}
                            id="project-recurrence-every"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={99}
                            aria-invalid={fieldState.invalid}
                          />
                        </Field>
                      )}
                    />
                    <Controller
                      name="recurrenceUnit"
                      control={form.control}
                      render={({ field }) => (
                        <Field>
                          <Select value={field.value} onValueChange={(value) => value && field.onChange(value)}>
                            <SelectTrigger aria-label="Unité de la récurrence" className="w-full">
                              <SelectValue>{(unit: RecurrenceUnit) => RECURRENCE_UNITS[unit]}</SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {(Object.keys(RECURRENCE_UNITS) as RecurrenceUnit[]).map((unit) => (
                                <SelectItem key={unit} value={unit}>
                                  {RECURRENCE_UNITS[unit]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                      )}
                    />
                  </div>
                  {form.formState.errors.recurrenceEvery && (
                    <FieldError errors={[form.formState.errors.recurrenceEvery]} />
                  )}
                  <Controller
                    name="recurrenceEndDate"
                    control={form.control}
                    render={({ field }) => (
                      <Field>
                        <FieldLabel htmlFor="project-recurrence-end">Jusqu&apos;au</FieldLabel>
                        <Input {...field} id="project-recurrence-end" type="date" />
                        <FieldDescription>
                          Facultatif. À chaque date, une copie du projet et de ses tâches est créée,
                          décalée d&apos;autant à partir du début de celui-ci.
                          {project?.recurrenceEvery != null &&
                            (project.recurrenceNextDate
                              ? ` Prochaine copie : ${formatDateOnly(project.recurrenceNextDate)}.`
                              : " La série est terminée.")}
                        </FieldDescription>
                      </Field>
                    )}
                  />
                </>
              )}
            </div>
            </FieldGroup>
            <FieldGroup className={group}>
              <h3 className={heading}>Travail</h3>
            <div className={pair}>
            <Controller
              name="responsibleEmployeeId"
              control={form.control}
              render={({ field }) => (
                <EmployeeSelect
                  id="project-responsible"
                  label="Responsable du projet"
                  value={field.value}
                  onChange={field.onChange}
                  fallbackName={project?.responsibleName}
                />
              )}
            />
            </div>
            {!isEditing && <TaskLines lines={tasks} onChange={changeTasks} />}
            <Controller
              name="description"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="project-description">Description</FieldLabel>
                  <Textarea {...field} id="project-description" rows={3} />
                </Field>
              )}
            />
            </FieldGroup>
          </div>
        </form>

        <ClientQuickView clientId={clientId} open={viewingClient} onOpenChange={setViewingClient} />

        <SheetFooter>
          {/* Enabled even on a billed job: the money fields are frozen, the rest is not, and
              a description that cannot be saved is a form that lies about being editable. */}
          <Button type="submit" form="project-form" disabled={pending}>
            {pending && <Spinner />}
            {isEditing ? "Enregistrer" : "Créer le projet"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** The tasks of a new project: what to do, and who does it. */
function TaskLines({ lines, onChange }: { lines: TaskLine[]; onChange: (lines: TaskLine[]) => void }) {
  function update(key: number, patch: Partial<TaskLine>) {
    onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  return (
    <Field>
      <FieldLabel>Tâches</FieldLabel>
      <div className="space-y-3">
        {lines.map((line, index) => (
          <div key={line.key} className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex items-start gap-2">
              <Textarea
                aria-label={`Description de la tâche ${index + 1}`}
                placeholder="Ce qu'il y a à faire"
                rows={2}
                value={line.description}
                onChange={(event) => update(line.key, { description: event.target.value })}
              />
              {lines.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Retirer la tâche ${index + 1}`}
                  onClick={() => onChange(lines.filter((item) => item.key !== line.key))}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            <EmployeeSelect
              id={`project-task-employee-${line.key}`}
              label="Attitré à"
              value={line.employeeId}
              onChange={(employeeId) => update(line.key, { employeeId })}
              emptyLabel="Personne"
            />
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => onChange([...lines, blankTask()])}>
        <Plus />
        Ajouter une tâche
      </Button>
      <FieldDescription>
        Les tâches remplissent la description, et la personne attitrée est ajoutée aux assignations du projet.
      </FieldDescription>
    </Field>
  );
}
