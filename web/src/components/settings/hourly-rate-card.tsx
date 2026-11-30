"use client";

import { useEffect } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import * as z from "zod";
import { toast } from "sonner";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  useBillingSettingsQuery,
  useSavePricing,
  type BillingSettings,
} from "@/hooks/use-billing-settings";
import { useWageClassificationsQuery } from "@/hooks/use-wage-classifications";
import { WageClassificationsCard } from "@/components/settings/wage-classifications-card";
import { ApiError } from "@/lib/api";
import { ex } from "@/lib/placeholders";

/** "85", "85,50" and "85.50" all, because a rate is written with a comma here. */
const AMOUNT = /^\d+([.,]\d{1,2})?$/;

const amount = z
  .string()
  .trim()
  .refine((value) => value === "" || AMOUNT.test(value.replace(/\s/g, "")), {
    message: "Écrivez un montant, par exemple 85 ou 85,50.",
  });

const formSchema = z.object({
  mode: z.enum(["Fixe", "Classement"]),
  hourlyRate: amount,
  hourlyCost: amount,
});

type FormValues = z.infer<typeof formSchema>;

function money(amount: number): string {
  return new Intl.NumberFormat("fr-CA", {
    style: "currency",
    currency: "CAD",
  }).format(amount);
}

function amountText(value: number | null | undefined) {
  if (value == null) return "";
  return value % 1 === 0 ? String(value) : value.toFixed(2).replace(".", ",");
}

function toFormValues(settings?: BillingSettings): FormValues {
  return {
    mode: settings?.hourlyRateMode ?? "Fixe",
    hourlyRate: amountText(settings?.defaultHourlyRate),
    hourlyCost: amountText(settings?.defaultHourlyCost),
  };
}

function parseAmount(value: string) {
  const typed = value.replace(/\s/g, "").replace(",", ".");
  return typed === "" ? null : Number(typed);
}

/**
 * What an hour of labour costs by default.
 *
 * Left empty on purpose by a company that prices every job on its own: the field is the
 * starting point of a Main-d'œuvre line, never a ceiling, and nothing refuses to work without
 * it.
 */
export function HourlyRateCard({
  withClassifications = false,
}: {
  /** In the guide: the classifications are filled right here once « Selon les classements » is chosen. */
  withClassifications?: boolean;
} = {}) {
  const { data: settings, isLoading } = useBillingSettingsQuery();
  const save = useSavePricing();
  const { data: classifications } = useWageClassificationsQuery();

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toFormValues(settings),
  });

  useEffect(() => {
    if (settings) form.reset(toFormValues(settings));
  }, [settings, form]);

  const mode = useWatch({ control: form.control, name: "mode" });
  const byClass = mode === "Classement";

  async function onSubmit(values: FormValues) {
    try {
      await save.mutateAsync({
        // By classification the rates come from each step; the hidden fields keep what was saved.
        defaultHourlyRate: byClass
          ? (settings?.defaultHourlyRate ?? null)
          : parseAmount(values.hourlyRate),
        defaultHourlyCost: byClass
          ? (settings?.defaultHourlyCost ?? null)
          : parseAmount(values.hourlyCost),
        setHourlyCost: true,
        hourlyRateMode: values.mode,
        marginMode: settings?.marginMode ?? "Multiplication",
        defaultPricePolicyId: settings?.defaultPricePolicyId ?? null,
      });
      toast.success("Taux horaire enregistré.");
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Impossible d'enregistrer ce taux.",
      );
    }
  }

  if (isLoading) return <Skeleton className="h-64 max-w-2xl" />;

  return (
    <div className="space-y-4">
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="size-4" />
            Taux horaire
          </CardTitle>
          <CardDescription>
            {settings?.hourlyRateMode === "Classement"
              ? "Le prix et le coût d'une heure viennent du classement de chaque employé."
              : settings?.defaultHourlyRate != null
                ? `Une heure de main-d'œuvre est facturée ${money(settings.defaultHourlyRate)} par défaut.`
                : "Aucun taux enregistré : une ligne de main-d'œuvre part alors d'un montant vide."}
          </CardDescription>
        </CardHeader>

        <form
          id="hourly-rate-form"
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
        >
          <CardContent>
            <FieldGroup>
              <Controller
                name="mode"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel>Comment chargez-vous vos heures ?</FieldLabel>
                    <div
                      role="radiogroup"
                      className="grid gap-2 sm:grid-cols-2"
                    >
                      {[
                        {
                          value: "Fixe" as const,
                          title: "Un taux fixe",
                          text: "Le même prix de l'heure pour tout le monde.",
                        },
                        {
                          value: "Classement" as const,
                          title: "Selon les classements",
                          text: "Le prix de l'échelon de chaque employé : apprenti, compagnon…",
                        },
                      ].map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={field.value === option.value}
                          onClick={() => field.onChange(option.value)}
                          className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                            field.value === option.value
                              ? "border-primary bg-primary/5"
                              : "border-border hover:bg-muted/40"
                          }`}
                        >
                          <span className="block font-medium text-foreground">
                            {option.title}
                          </span>
                          <span className="text-muted-foreground">
                            {option.text}
                          </span>
                        </button>
                      ))}
                    </div>
                    {field.value === "Classement" && (
                      <FieldDescription>
                        Le prix vendant et le coûtant de chaque heure viennent
                        de l&apos;échelon de l&apos;employé.
                        {withClassifications
                          ? " Créez vos classements ci-dessous, puis choisissez l'échelon dans le salaire de chaque employé."
                          : " Remplissez l'onglet Classements (Paramètres › Taux › Classements), puis choisissez l'échelon dans le salaire de chaque employé."}
                      </FieldDescription>
                    )}
                    {field.value === "Classement" && withClassifications && (
                      // Its own sheet saves on its own: kept from submitting the rate form around it.
                      <div className="mt-2" onSubmit={(event) => event.stopPropagation()}>
                        <WageClassificationsCard embedded />
                      </div>
                    )}
                    {field.value === "Classement" &&
                      !withClassifications &&
                      classifications &&
                      classifications.length === 0 && (
                        <Alert variant="destructive" className="mt-2">
                          <AlertTitle>Aucun classement</AlertTitle>
                          <AlertDescription>
                            Ajoutez au moins un classement dans l&apos;onglet
                            Classements, sinon vos heures n&apos;auront pas de prix.
                          </AlertDescription>
                        </Alert>
                      )}
                  </Field>
                )}
              />
              {!byClass && (
                <>
                  <Controller
                    name="hourlyRate"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field
                        data-invalid={fieldState.invalid}
                        className="max-w-xs"
                      >
                        <FieldLabel htmlFor="default-hourly-rate">
                          Taux vendant par défaut
                        </FieldLabel>
                        <InputGroup>
                          <InputGroupInput
                            {...field}
                            id="default-hourly-rate"
                            inputMode="decimal"
                            placeholder={ex("85,00")}
                            aria-invalid={fieldState.invalid}
                          />
                          <InputGroupAddon align="inline-end">
                            <InputGroupText>$ / h</InputGroupText>
                          </InputGroupAddon>
                        </InputGroup>
                        {fieldState.invalid ? (
                          <FieldError errors={[fieldState.error]} />
                        ) : (
                          <FieldDescription>
                            C&apos;est le prix de départ d&apos;une ligne
                            Main-d&apos;œuvre sur une facture. Chaque ligne
                            reste modifiable.
                          </FieldDescription>
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name="hourlyCost"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field
                        data-invalid={fieldState.invalid}
                        className="max-w-xs"
                      >
                        <FieldLabel htmlFor="default-hourly-cost">
                          Taux coûtant
                        </FieldLabel>
                        <InputGroup>
                          <InputGroupInput
                            {...field}
                            id="default-hourly-cost"
                            inputMode="decimal"
                            placeholder={ex("45,00")}
                            aria-invalid={fieldState.invalid}
                          />
                          <InputGroupAddon align="inline-end">
                            <InputGroupText>$ / h</InputGroupText>
                          </InputGroupAddon>
                        </InputGroup>
                        {fieldState.invalid ? (
                          <FieldError errors={[fieldState.error]} />
                        ) : (
                          <FieldDescription>
                            Ce qu&apos;une heure vous coûte. Sert à calculer le
                            coût et le profit de vos projets.
                          </FieldDescription>
                        )}
                      </Field>
                    )}
                  />
                </>
              )}
            </FieldGroup>
          </CardContent>

          <CardFooter>
            <Button
              type="submit"
              form="hourly-rate-form"
              disabled={save.isPending}
            >
              {save.isPending && <Spinner />}
              Enregistrer
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
