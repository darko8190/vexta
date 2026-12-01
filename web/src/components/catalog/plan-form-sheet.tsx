"use client";

import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import * as z from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { RequiredMark } from "@/components/ui/required-mark";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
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
import { useModulesQuery, useSavePlan } from "@/hooks/use-catalog";
import { useFeaturesQuery } from "@/hooks/use-features";
import { ApiError } from "@/lib/api";
import { centsToFieldValue, parseAmountToCents } from "@/lib/money";
import { moduleIcon } from "@/lib/module-icons";
import type { PlanRecord } from "@/lib/types";
import { ex } from "@/lib/placeholders";

const MIN_CENTS = 100;
const MAX_CENTS = 10_000_000;
const MAX_SEATS = 500;

// Shared by both ends of the range: same rule, same wording.
const seatField = z
  .string()
  .trim()
  .regex(/^\d{1,3}$/, "Entrez un nombre.")
  .refine((v) => Number(v) >= 1, "Au moins 1 : le propriétaire compte dans le total.")
  .refine((v) => Number(v) <= MAX_SEATS, `${MAX_SEATS} au maximum.`);

const formSchema = z.object({
  name: z.string().trim().min(1, "Le nom est requis.").max(60, "60 caractères maximum."),
  description: z.string().trim().max(300, "300 caractères maximum."),
  amount: z
    .string()
    .trim()
    .min(1, "Entrez un montant.")
    .refine((v) => parseAmountToCents(v) !== null, "Écrivez un montant comme 49 ou 49,99.")
    .refine((v) => (parseAmountToCents(v) ?? 0) >= MIN_CENTS, "Le tarif minimum est de 1 $.")
    .refine((v) => (parseAmountToCents(v) ?? 0) <= MAX_CENTS, "Le tarif maximum est de 100 000 $."),
  minUsers: seatField,
  maxUsers: seatField,
  // Empty: the maximum is a ceiling. A number: what each user past it costs a month.
  extraUserAmount: z
    .string()
    .trim()
    .refine((v) => v === "" || parseAmountToCents(v) !== null, "Écrivez un montant comme 12 ou 12,50.")
    .refine((v) => v === "" || (parseAmountToCents(v) ?? 0) <= MAX_CENTS, "100 000 $ au maximum."),
  // Zero is allowed here and nowhere else in this form: it is how a plan says the feature is
  // not included at all, which is the honest answer on a cheap tier.
  monthlyReceiptScans: z
    .string()
    .trim()
    .regex(/^\d{1,5}$/, "Entrez un nombre entre 0 et 10 000.")
    .refine((v) => Number(v) <= 10_000, "Dix mille lectures par mois, c'est déjà beaucoup."),
  trialDays: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, "Entrez un nombre entre 0 et 365.")
    .refine((v) => Number(v) <= 365, "Un an d'essai n'est plus un essai."),
  discountPercent: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, "Entrez un pourcentage entre 0 et 100.")
    .refine((v) => Number(v) <= 100, "Un rabais ne peut pas dépasser 100 %."),
  discountMonths: z
    .string()
    .trim()
    .regex(/^\d{1,2}$/, "Entrez un nombre de mois entre 0 et 36.")
    .refine((v) => Number(v) <= 36, "Trente-six mois, c'est le maximum."),
  // A string for the same reason as the amount: coercion breaks the resolver's typing.
  sortOrder: z.string().trim().regex(/^\d{1,3}$/, "Entrez un nombre entre 0 et 999."),
  isPublished: z.boolean(),
  moduleIds: z.array(z.string()),
  featureIds: z.array(z.string()),
});

// On the object rather than on either field: a range is only wrong as a pair, and the message
// belongs on the maximum, which is the one the super admin just typed.
const planSchema = formSchema
  .refine(
    (values) => Number(values.minUsers) <= Number(values.maxUsers),
    { message: "Le maximum doit être au moins égal au minimum.", path: ["maxUsers"] },
  )
  // Each half of the discount is meaningless alone: a percentage with no duration never
  // applies, and a duration with no percentage takes nothing off. Caught here rather than left
  // to the server, so the message lands on the field that is missing.
  .refine(
    (values) => !(Number(values.discountPercent) > 0 && Number(values.discountMonths) === 0),
    { message: "Pendant combien de mois ?", path: ["discountMonths"] },
  )
  .refine(
    (values) => !(Number(values.discountMonths) > 0 && Number(values.discountPercent) === 0),
    { message: "Quel pourcentage ?", path: ["discountPercent"] },
  );

type FormValues = z.infer<typeof formSchema>;

function toFormValues(plan?: PlanRecord): FormValues {
  return {
    name: plan?.name ?? "",
    description: plan?.description ?? "",
    amount: plan ? centsToFieldValue(plan.amountCents) : "",
    minUsers: String(plan?.minUsers ?? 1),
    maxUsers: String(plan?.maxUsers ?? 1),
    extraUserAmount: plan?.extraUserAmountCents != null ? centsToFieldValue(plan.extraUserAmountCents) : "",
    // 100 on a new plan, and whatever the plan says on an existing one — including the zero
    // every plan was given when the column arrived.
    monthlyReceiptScans: String(plan?.monthlyReceiptScans ?? 100),
    trialDays: String(plan?.trialDays ?? 0),
    discountPercent: String(plan?.discountPercent ?? 0),
    discountMonths: String(plan?.discountMonths ?? 0),
    sortOrder: String(plan?.sortOrder ?? 0),
    isPublished: plan?.isPublished ?? false,
    moduleIds: plan?.modules.map((m) => m.id) ?? [],
    featureIds: plan?.features?.map((f) => f.id) ?? [],
  };
}

export function PlanFormSheet({
  open,
  onOpenChange,
  plan,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan?: PlanRecord;
}) {
  const isEditing = Boolean(plan);
  const save = useSavePlan();
  const { data: modules } = useModulesQuery();
  const { data: features } = useFeaturesQuery();

  const form = useForm<FormValues>({
    resolver: zodResolver(planSchema),
    defaultValues: toFormValues(plan),
  });

  useEffect(() => {
    if (open) form.reset(toFormValues(plan));
  }, [open, plan, form]);

  async function onSubmit(values: FormValues) {
    const amountCents = parseAmountToCents(values.amount);
    if (amountCents == null) return;

    try {
      await save.mutateAsync({
        id: plan?.id,
        values: {
          name: values.name,
          description: values.description ? values.description : null,
          amountCents,
          minUsers: Number(values.minUsers),
          maxUsers: Number(values.maxUsers),
          extraUserAmountCents: values.extraUserAmount ? parseAmountToCents(values.extraUserAmount) : null,
          monthlyReceiptScans: Number(values.monthlyReceiptScans),
          trialDays: Number(values.trialDays),
          discountPercent: Number(values.discountPercent),
          discountMonths: Number(values.discountMonths),
          sortOrder: Number(values.sortOrder),
          isPublished: values.isPublished,
          moduleIds: values.moduleIds,
          featureIds: values.featureIds,
        },
      });
      toast.success(isEditing ? "Forfait mis à jour." : "Forfait créé.");
      onOpenChange(false);
    } catch (error) {
      // The API explains refusals in French: no Stripe key, Stripe saying no, a bad amount.
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer le forfait.");
    }
  }

  // useWatch, not form.watch: the React Compiler lint rejects the latter inside render.
  const watchedAmount = useWatch({ control: form.control, name: "amount" });
  const amountChanged = isEditing && parseAmountToCents(watchedAmount ?? "") !== plan?.amountCents;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{isEditing ? "Modifier le forfait" : "Nouveau forfait"}</SheetTitle>
          <SheetDescription>
            Les forfaits publiés s&apos;affichent sur le site public et peuvent être choisis à l&apos;inscription.
          </SheetDescription>
        </SheetHeader>

        <form
          id="plan-form"
          className="flex-1 overflow-y-auto px-4"
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
        >
          <FieldGroup>
            <Controller
              name="name"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="plan-name">
                    Nom du forfait
                    <RequiredMark />
                  </FieldLabel>
                  <Input {...field} id="plan-name" placeholder={ex("Essentiel")} aria-invalid={fieldState.invalid} />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <Controller
              name="description"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="plan-description">Description</FieldLabel>
                  <Textarea
                    {...field}
                    id="plan-description"
                    rows={2}
                    placeholder={ex("Pour une petite équipe qui démarre.")}
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <Controller
              name="amount"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="plan-amount">
                    Tarif mensuel (CAD)
                    <RequiredMark />
                  </FieldLabel>
                  <Input
                    {...field}
                    id="plan-amount"
                    inputMode="decimal"
                    placeholder={ex("49")}
                    aria-invalid={fieldState.invalid}
                  />
                  <FieldDescription>
                    {fieldState.error?.message ??
                      (amountChanged
                        ? "Changer le montant crée un nouveau prix dans Stripe. Les abonnements en cours gardent l'ancien tarif jusqu'à ce que vous les migriez dans Stripe."
                        : "Enregistrer crée le prix correspondant dans Stripe.")}
                  </FieldDescription>
                </Field>
              )}
            />

            <Field>
              <FieldLabel>Nombre d&apos;utilisateurs</FieldLabel>
              <div className="grid grid-cols-2 gap-3">
                <Controller
                  name="minUsers"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="plan-min-users" className="text-xs font-normal text-muted-foreground">
                        Minimum
                      </FieldLabel>
                      <Input
                        {...field}
                        id="plan-min-users"
                        inputMode="numeric"
                        placeholder={ex("1")}
                        aria-invalid={fieldState.invalid}
                      />
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                <Controller
                  name="maxUsers"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="plan-max-users" className="text-xs font-normal text-muted-foreground">
                        Maximum
                      </FieldLabel>
                      <Input
                        {...field}
                        id="plan-max-users"
                        inputMode="numeric"
                        placeholder={ex("5")}
                        aria-invalid={fieldState.invalid}
                      />
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
              </div>
              <FieldDescription>
                Le propriétaire compte dans le total. Seul le maximum est appliqué. Le minimum sert
                à situer le forfait sur la page des tarifs. Baisser le maximum ne déconnecte
                personne — les entreprises déjà au-dessus gardent leurs accès jusqu&apos;à ce
                qu&apos;elles en retirent.
              </FieldDescription>
            </Field>

            <Controller
              name="extraUserAmount"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="plan-extra-user">Prix par utilisateur de plus</FieldLabel>
                  <InputGroup className="max-w-xs">
                    <InputGroupInput
                      {...field}
                      id="plan-extra-user"
                      inputMode="decimal"
                      placeholder={ex("12,00")}
                      aria-invalid={fieldState.invalid}
                    />
                    <InputGroupAddon align="inline-end">
                      <InputGroupText>$ / mois</InputGroupText>
                    </InputGroupAddon>
                  </InputGroup>
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    <FieldDescription>
                      Ce que coûte chaque utilisateur au-delà du maximum. Vide : impossible de dépasser
                      le maximum, la case « Accès » ne peut plus être cochée.
                    </FieldDescription>
                  )}
                </Field>
              )}
            />

            <Controller
              name="monthlyReceiptScans"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="plan-scans">Lectures de reçus par mois</FieldLabel>
                  <Input
                    {...field}
                    id="plan-scans"
                    inputMode="numeric"
                    placeholder={ex("100")}
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    <FieldDescription>
                      Combien de reçus les entreprises de ce forfait peuvent faire lire par
                      l&apos;IA chaque mois. C&apos;est la seule chose ici qui vous coûte à
                      l&apos;usage. <strong>0</strong> retire la fonction du forfait : le bouton
                      n&apos;apparaît pas, plutôt que d&apos;apparaître et de refuser. Le compteur
                      repart le 1er du mois.
                    </FieldDescription>
                  )}
                </Field>
              )}
            />

            <Controller
              name="trialDays"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="plan-trial">Jours d&apos;essai gratuit</FieldLabel>
                  <Input
                    {...field}
                    id="plan-trial"
                    inputMode="numeric"
                    placeholder={ex("14")}
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    <FieldDescription>
                      Au-dessus de zéro, l&apos;inscription à ce forfait <strong>ne demande pas
                      de carte de crédit</strong> : l&apos;entreprise entre tout de suite, et une
                      bande en haut de l&apos;écran compte les jours qui restent avec un bouton
                      pour s&apos;abonner. <strong>0</strong> garde le comportement habituel, le
                      paiement à l&apos;inscription.
                    </FieldDescription>
                  )}
                </Field>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                name="discountPercent"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="plan-discount">Rabais de départ (%)</FieldLabel>
                    <Input
                      {...field}
                      id="plan-discount"
                      inputMode="numeric"
                      placeholder={ex("15")}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                name="discountMonths"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="plan-discount-months">Pendant (mois)</FieldLabel>
                    <Input
                      {...field}
                      id="plan-discount-months"
                      inputMode="numeric"
                      placeholder={ex("3")}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </div>
            <FieldDescription>
              15 % pendant les 3 premiers mois, par exemple. Le rabais est appliqué par Stripe
              sur les vraies factures, pas calculé ici — c&apos;est ce qui fait que le reçu du
              client et notre affichage disent la même chose. Changer le rabais crée un nouveau
              coupon : les entreprises déjà abonnées gardent celui qu&apos;elles ont.
            </FieldDescription>

            <Controller
              name="moduleIds"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel>Modules inclus</FieldLabel>
                  {!modules || modules.length === 0 ? (
                    <FieldDescription>
                      Aucun module n&apos;existe encore. Créez-en dans la page Modules pour pouvoir les inclure ici.
                    </FieldDescription>
                  ) : (
                    <div className="space-y-2">
                      {modules.map((module) => {
                        const Icon = moduleIcon(module.icon);
                        const checked = field.value.includes(module.id);
                        return (
                          <label
                            key={module.id}
                            className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 transition-colors hover:bg-muted/40"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(next) =>
                                field.onChange(
                                  next === true
                                    ? [...field.value, module.id]
                                    : field.value.filter((id: string) => id !== module.id),
                                )
                              }
                            />
                            <Icon className="size-4 shrink-0 text-muted-foreground" />
                            <span className="text-sm text-foreground">{module.title}</span>
                            {!module.isPublished && (
                              <span className="ml-auto text-xs text-muted-foreground">masqué</span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </Field>
              )}
            />

            <Controller
              name="featureIds"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel>Fonctionnalités incluses</FieldLabel>
                  <FieldDescription>
                    Un module est un onglet ; une fonctionnalité est ce qu&apos;on a le droit de
                    faire dedans. Décocher une fonctionnalité ne retire aucun écran — le bouton
                    concerné disparaît, plutôt que d&apos;apparaître et de refuser.
                  </FieldDescription>
                  {!features || features.length === 0 ? (
                    <FieldDescription>
                      Aucune fonctionnalité n&apos;existe encore. Créez-en dans la page
                      Fonctionnalités pour pouvoir les inclure ici.
                    </FieldDescription>
                  ) : (
                    <div className="space-y-2">
                      {features.map((feature) => {
                        const Icon = moduleIcon(feature.icon);
                        const checked = field.value.includes(feature.id);
                        return (
                          <label
                            key={feature.id}
                            className="flex cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2 transition-colors hover:bg-muted/40"
                          >
                            <Checkbox
                              className="mt-0.5"
                              checked={checked}
                              onCheckedChange={(next) =>
                                field.onChange(
                                  next === true
                                    ? [...field.value, feature.id]
                                    : field.value.filter((id: string) => id !== feature.id),
                                )
                              }
                            />
                            <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                            <span className="min-w-0">
                              <span className="block text-sm text-foreground">{feature.name}</span>
                              <span className="block text-xs text-muted-foreground">
                                {feature.description}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </Field>
              )}
            />

            <Controller
              name="sortOrder"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="plan-order">Ordre d&apos;affichage</FieldLabel>
                  <Input {...field} id="plan-order" inputMode="numeric" />
                  <FieldDescription>Les plus petits nombres apparaissent en premier.</FieldDescription>
                </Field>
              )}
            />

            <Controller
              name="isPublished"
              control={form.control}
              render={({ field }) => (
                <Field orientation="horizontal">
                  <Checkbox
                    id="plan-published"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                  <FieldLabel htmlFor="plan-published">Offrir ce forfait au public</FieldLabel>
                </Field>
              )}
            />
            <FieldDescription>
              Un forfait ne peut être publié que si Stripe est configuré : afficher un prix que
              personne ne peut payer est pire que ne rien afficher.
            </FieldDescription>
          </FieldGroup>
        </form>

        <SheetFooter>
          <Button type="submit" form="plan-form" disabled={save.isPending}>
            {save.isPending && <Spinner />}
            {isEditing ? "Enregistrer" : "Créer le forfait"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
