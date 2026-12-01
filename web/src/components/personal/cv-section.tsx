"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useFieldArray, useForm, useWatch, type FieldErrors } from "react-hook-form";
import * as z from "zod";
import { BadgeCheck, GraduationCap, Plus, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { CountrySelect, SubdivisionField } from "@/components/addresses/country-field";
import { AnswerFileInput } from "@/components/forms/answer-file-input";
import { CvCredentials } from "@/components/personal/cv-credentials";
import { CvLanguages } from "@/components/personal/cv-languages";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { usePersonalProfileQuery, useSavePersonalProfile } from "@/hooks/use-personal-profile";
import { useEmployeeCvQuery, useSaveEmployeeCv } from "@/hooks/use-employee-file";
import { ApiError } from "@/lib/api";
import { defaultCountryName, isKnownSubdivision, subdivisionLabel } from "@/lib/geo";
import { ex } from "@/lib/placeholders";
import type { PersonalProfile } from "@/lib/types";

const YEAR = /^(19|20)\d{2}$/;

const formSchema = z.object({
  phone: z.string().trim().max(40, "40 caractères maximum."),
  headline: z.string().trim().max(200, "200 caractères maximum."),
  summary: z.string().trim().max(4000, "4000 caractères maximum."),
  line1: z.string().trim().max(200, "200 caractères maximum."),
  line2: z.string().trim().max(200, "200 caractères maximum."),
  postalCode: z.string().trim().max(20, "20 caractères maximum."),
  city: z.string().trim().max(100, "100 caractères maximum."),
  province: z.string().trim().max(80, "80 caractères maximum."),
  country: z.string().trim().max(80, "80 caractères maximum."),
  availableFrom: z.string(),
  credentials: z
    .array(
      z
        .object({
          credentialId: z.string(),
          kind: z.enum(["Formation", "Permis", "Carte"]),
          name: z.string().trim().min(1, "Le nom est requis.").max(200, "200 caractères maximum."),
          startedOn: z.string(),
          endedOn: z.string(),
          note: z.string().trim().max(1000, "1000 caractères maximum."),
          photos: z.array(z.object({ id: z.string(), fileName: z.string() })).max(6, "Six photos au maximum."),
        })
        .refine((x) => !x.startedOn || !x.endedOn || x.endedOn >= x.startedOn, {
          message: "La fin précède le début.",
          path: ["endedOn"],
        }),
    )
    .max(30, "Trente cartes au maximum."),
  languages: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Nommez la langue.").max(60, "60 caractères maximum."),
        spoken: z.enum(["Aucun", "Notions", "Intermediaire", "Courant", "Maternelle"]),
        written: z.enum(["Aucun", "Notions", "Intermediaire", "Courant", "Maternelle"]),
      }),
    )
    .max(20, "Vingt langues au maximum."),
  resumeMediaAssetId: z.string().nullable(),
  resumeFileName: z.string(),
  experiences: z
    .array(
      z.object({
        title: z.string().trim().min(1, "Le poste est requis.").max(200, "200 caractères maximum."),
        employer: z.string().trim().max(200, "200 caractères maximum."),
        location: z.string().trim().max(200, "200 caractères maximum."),
        startedOn: z.string(),
        endedOn: z.string(),
        description: z.string().trim().max(2000, "2000 caractères maximum."),
      }),
    )
    .max(20, "Vingt expériences au maximum."),
  education: z
    .array(
      z.object({
        program: z.string().trim().min(1, "La formation est requise.").max(200, "200 caractères maximum."),
        school: z.string().trim().max(200, "200 caractères maximum."),
        // A string like every other number in this codebase's forms: a coerced number makes the
        // schema's input and output types differ, which the resolver refuses.
        completedYear: z
          .string()
          .trim()
          .refine((value) => value === "" || YEAR.test(value), "Entrez une année à quatre chiffres."),
        notes: z.string().trim().max(1000, "1000 caractères maximum."),
      }),
    )
    .max(10, "Dix formations au maximum."),
});

type FormValues = z.infer<typeof formSchema>;

/** The CV's sections, one sub-tab each, and the fields each one holds. */
const CV_TABS: { value: string; label: string; fields: (keyof FormValues)[] }[] = [
  {
    value: "vous",
    label: "Vous",
    fields: ["phone", "headline", "summary", "line1", "line2", "postalCode", "city", "province", "country", "availableFrom"],
  },
  { value: "experience", label: "Expérience", fields: ["experiences"] },
  { value: "cartes", label: "Cartes et compétences", fields: ["credentials"] },
  { value: "formation", label: "Formation", fields: ["education"] },
  { value: "langues", label: "Langues", fields: ["languages"] },
];

function toFormValues(profile?: PersonalProfile): FormValues {
  return {
    phone: profile?.phone ?? "",
    headline: profile?.headline ?? "",
    summary: profile?.summary ?? "",
    line1: profile?.line1 ?? "",
    line2: profile?.line2 ?? "",
    postalCode: profile?.postalCode ?? "",
    city: profile?.city ?? "",
    province: profile?.province ?? "",
    country: profile?.country ?? defaultCountryName,
    availableFrom: profile?.availableFrom ?? "",
    credentials:
      profile?.credentials?.map((x) => ({
        credentialId: x.id,
        kind: x.kind,
        name: x.name,
        startedOn: x.startedOn ?? "",
        endedOn: x.endedOn ?? "",
        note: x.note ?? "",
        photos: x.photos,
      })) ?? [],
    languages: profile?.languages ?? [],
    resumeMediaAssetId: profile?.resumeMediaAssetId ?? null,
    resumeFileName: profile?.resumeFileName ?? "",
    experiences:
      profile?.experiences.map((x) => ({
        title: x.title,
        employer: x.employer ?? "",
        location: x.location ?? "",
        startedOn: x.startedOn ?? "",
        endedOn: x.endedOn ?? "",
        description: x.description ?? "",
      })) ?? [],
    education:
      profile?.education.map((x) => ({
        program: x.program,
        school: x.school ?? "",
        completedYear: x.completedYear ? String(x.completedYear) : "",
        notes: x.notes ?? "",
      })) ?? [],
  };
}

/**
 * Somebody's own CV, written once and sent to every company they answer.
 *
 * The two things that make it enough to apply with — a telephone number, and either one job or
 * an uploaded document — are said at the top as a list of what is missing, because this screen
 * is the gate between the person and a job application. "Incomplete" without saying what is
 * incomplete is the one message nobody can act on.
 */
export function CvSection({
  employeeId,
  readOnly = false,
}: {
  /**
   * An employee's CV on their file, kept by the company: the same form, saved to the file.
   * Omitted: the person's own CV, in their space.
   */
  employeeId?: string;
  /** Shown but not changed: the person keeps it themselves. */
  readOnly?: boolean;
} = {}) {
  const mine = usePersonalProfileQuery(!employeeId);
  const theirs = useEmployeeCvQuery(employeeId);
  const source = employeeId
    ? { ...theirs, data: theirs.data?.profile }
    : mine;
  const { data: profile, isLoading, isError, error, refetch } = source;
  const saveMine = useSavePersonalProfile();
  const saveTheirs = useSaveEmployeeCv(employeeId);
  const save = employeeId ? saveTheirs : saveMine;

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toFormValues(profile),
  });

  useEffect(() => {
    if (profile) form.reset(toFormValues(profile));
  }, [profile, form]);

  const country = useWatch({ control: form.control, name: "country" });
  const resumeId = useWatch({ control: form.control, name: "resumeMediaAssetId" });
  const resumeName = useWatch({ control: form.control, name: "resumeFileName" });

  const [tab, setTab] = useState("vous");

  // A field left wrong in a tab that is not showing would make the button seem to do nothing:
  // the first tab holding an error is opened instead.
  function onInvalid(errors: FieldErrors<FormValues>) {
    const first = CV_TABS.find((item) => item.fields.some((name) => name in errors));
    if (first) setTab(first.value);
    toast.error("Corrigez les champs indiqués avant d'enregistrer.");
  }

  const experiences = useFieldArray({ control: form.control, name: "experiences" });
  const education = useFieldArray({ control: form.control, name: "education" });

  async function onSubmit(values: FormValues) {
    try {
      await save.mutateAsync({
        phone: values.phone || null,
        headline: values.headline || null,
        summary: values.summary || null,
        line1: values.line1 || null,
        line2: values.line2 || null,
        postalCode: values.postalCode || null,
        addressIncluded: true,
        city: values.city || null,
        province: values.province || null,
        country: values.country || null,
        availableFrom: values.availableFrom || null,
        credentials: values.credentials.map((x) => ({
          id: x.credentialId || null,
          kind: x.kind,
          name: x.name,
          startedOn: x.startedOn || null,
          endedOn: x.endedOn || null,
          note: x.note || null,
          photoMediaAssetIds: x.photos.map((photo) => photo.id),
        })),
        spokenLanguages: null,
        writtenLanguages: null,
        languages: values.languages.map((x) => ({ name: x.name.trim(), spoken: x.spoken, written: x.written })),
        resumeMediaAssetId: values.resumeMediaAssetId,
        experiences: values.experiences.map((x) => ({
          title: x.title,
          employer: x.employer || null,
          location: x.location || null,
          startedOn: x.startedOn || null,
          endedOn: x.endedOn || null,
          description: x.description || null,
        })),
        education: values.education.map((x) => ({
          program: x.program,
          school: x.school || null,
          completedYear: x.completedYear ? Number(x.completedYear) : null,
          notes: x.notes || null,
        })),
      });
      toast.success("CV enregistré.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Impossible d'enregistrer ce CV.");
    }
  }

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-10">
          <Spinner />
        </CardContent>
      </Card>
    );
  }

  if (isError) {
    return <LoadErrorState error={error} onRetry={() => void refetch()} />;
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} noValidate className="space-y-4">
      {!employeeId && profile && !profile.isComplete && (
        <Alert>
          <TriangleAlert />
          <AlertTitle>Il manque {profile.missing.join(" et ")}</AlertTitle>
          <AlertDescription>
            Un employeur doit pouvoir vous joindre et savoir ce que vous avez fait. Dès que ces
            deux éléments sont là, vous pouvez postuler aux offres publiées sur Vexta.
          </AlertDescription>
        </Alert>
      )}

      {!employeeId && profile?.isComplete && (
        <Alert>
          <BadgeCheck />
          <AlertTitle>Votre CV est prêt</AlertTitle>
          <AlertDescription>
            Vous pouvez postuler aux offres publiées sur les pages des entreprises.
          </AlertDescription>
        </Alert>
      )}

      <fieldset disabled={readOnly} className="min-w-0">
      <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <TabsList variant="line" className="mb-4">
            {CV_TABS.map((item) => (
              <TabsTrigger key={item.value} value={item.value} className="px-2.5">
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="vous">
          <Card>
            <CardHeader>
              <CardTitle>Vous</CardTitle>
              <CardDescription>
                {profile?.firstName} {profile?.lastName} — {profile?.email}. Le nom et le courriel{" "}
                {employeeId ? "viennent de la fiche de l'employé." : "viennent de votre compte."}
              </CardDescription>
            </CardHeader>

            <CardContent>
              <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Controller
                    name="phone"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="cv-phone">
                          Téléphone
                          <RequiredMark />
                        </FieldLabel>
                        <Input {...field} id="cv-phone" type="tel" placeholder={ex("418 555-0100")} aria-invalid={fieldState.invalid} />
                        {fieldState.invalid ? (
                          <FieldError errors={[fieldState.error]} />
                        ) : (
                          <FieldDescription>C&apos;est par là qu&apos;on vous rappellera.</FieldDescription>
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name="availableFrom"
                    control={form.control}
                    render={({ field }) => (
                      <Field>
                        <FieldLabel htmlFor="cv-available">Disponible à partir du</FieldLabel>
                        <Input {...field} id="cv-available" type="date" />
                        <FieldDescription>Laissez vide si vous êtes disponible tout de suite.</FieldDescription>
                      </Field>
                    )}
                  />
                </div>

                <Controller
                  name="headline"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="cv-headline">Titre</FieldLabel>
                      <Input
                        {...field}
                        id="cv-headline"
                        placeholder={ex("Charpentier-menuisier, 12 ans d'expérience")}
                        aria-invalid={fieldState.invalid}
                      />
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />

                <Controller
                  name="summary"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="cv-summary">En quelques mots</FieldLabel>
                      <Textarea {...field} id="cv-summary" rows={4} aria-invalid={fieldState.invalid} />
                      {fieldState.invalid ? (
                        <FieldError errors={[fieldState.error]} />
                      ) : (
                        <FieldDescription>
                          Souvent la meilleure chose sur un CV. Écrivez-le dans vos mots.
                        </FieldDescription>
                      )}
                    </Field>
                  )}
                />

                {/* The street address is not printed on the CV: it fills company forms for them. */}
                <div className="grid gap-4 sm:grid-cols-3">
                  <Controller
                    name="line1"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid} className="sm:col-span-2">
                        <FieldLabel htmlFor="cv-line1">Adresse</FieldLabel>
                        <Input {...field} id="cv-line1" placeholder={ex("123 rue Principale")} aria-invalid={fieldState.invalid} />
                        {fieldState.invalid ? (
                          <FieldError errors={[fieldState.error]} />
                        ) : (
                          <FieldDescription>Pas imprimée sur le CV : elle remplit pour vous les formulaires des entreprises.</FieldDescription>
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name="postalCode"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="cv-postal">Code postal</FieldLabel>
                        <Input {...field} id="cv-postal" placeholder={ex("G6V 1A1")} aria-invalid={fieldState.invalid} />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                  <Controller
                    name="line2"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid} className="sm:col-span-3">
                        <FieldLabel htmlFor="cv-line2">Appartement, bureau</FieldLabel>
                        <Input {...field} id="cv-line2" aria-invalid={fieldState.invalid} />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Controller
                    name="city"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="cv-city">Ville</FieldLabel>
                        <Input {...field} id="cv-city" placeholder={ex("Lévis")} aria-invalid={fieldState.invalid} />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                  <Controller
                    name="country"
                    control={form.control}
                    render={({ field }) => (
                      <Field>
                        <FieldLabel htmlFor="cv-country">Pays</FieldLabel>
                        <CountrySelect
                          id="cv-country"
                          value={field.value}
                          onChange={(next) => {
                            field.onChange(next);
                            if (!isKnownSubdivision(next, form.getValues("province"))) {
                              form.setValue("province", "");
                            }
                          }}
                        />
                      </Field>
                    )}
                  />
                  <Controller
                    name="province"
                    control={form.control}
                    render={({ field }) => (
                      <Field>
                        <FieldLabel htmlFor="cv-province">{subdivisionLabel(country)}</FieldLabel>
                        <SubdivisionField
                          id="cv-province"
                          value={field.value}
                          onChange={field.onChange}
                          countryName={country}
                        />
                      </Field>
                    )}
                  />
                </div>

                <Separator />

                <Field>
                  <FieldLabel htmlFor="cv-file">CV en document</FieldLabel>
                  <AnswerFileInput
                    id="cv-file"
                    fileName={resumeId ? resumeName : ""}
                    onFile={(asset) => {
                      form.setValue("resumeMediaAssetId", asset?.id ?? null, { shouldDirty: true });
                      form.setValue("resumeFileName", asset?.fileName ?? "", { shouldDirty: true });
                    }}
                  />
                  <FieldDescription>
                    Optionnel. Si vous préférez envoyer votre propre document, il remplace la section
                    Expérience ci-dessous — l&apos;un ou l&apos;autre suffit pour postuler.
                  </FieldDescription>
                </Field>

              </FieldGroup>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="experience">
          <Card>
            <CardHeader>
              <CardTitle>Expérience</CardTitle>
              <CardDescription>
                Le plus récent en premier. Laissez la date de fin vide pour l&apos;emploi que vous
                occupez.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {experiences.fields.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Aucune expérience inscrite. Ajoutez-en une, ou téléversez votre CV plus haut.
                </p>
              )}

              {experiences.fields.map((row, index) => (
                <div key={row.id} className="rounded-lg border border-border p-3">
                  <FieldGroup>
                    <div className="flex items-start gap-3">
                      <Controller
                        name={`experiences.${index}.title`}
                        control={form.control}
                        render={({ field, fieldState }) => (
                          <Field data-invalid={fieldState.invalid} className="flex-1">
                            <FieldLabel htmlFor={`cv-exp-title-${index}`}>
                              Poste
                              <RequiredMark />
                            </FieldLabel>
                            <Input
                              {...field}
                              id={`cv-exp-title-${index}`}
                              placeholder={ex("Charpentier")}
                              aria-invalid={fieldState.invalid}
                            />
                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                          </Field>
                        )}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="mt-6"
                        onClick={() => experiences.remove(index)}
                        aria-label={`Retirer l'expérience ${index + 1}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Controller
                        name={`experiences.${index}.employer`}
                        control={form.control}
                        render={({ field }) => (
                          <Field>
                            <FieldLabel htmlFor={`cv-exp-employer-${index}`}>Employeur</FieldLabel>
                            <Input {...field} id={`cv-exp-employer-${index}`} placeholder={ex("Construction Tremblay")} />
                          </Field>
                        )}
                      />
                      <Controller
                        name={`experiences.${index}.location`}
                        control={form.control}
                        render={({ field }) => (
                          <Field>
                            <FieldLabel htmlFor={`cv-exp-location-${index}`}>Endroit</FieldLabel>
                            <Input {...field} id={`cv-exp-location-${index}`} placeholder={ex("Québec")} />
                          </Field>
                        )}
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Controller
                        name={`experiences.${index}.startedOn`}
                        control={form.control}
                        render={({ field }) => (
                          <Field>
                            <FieldLabel htmlFor={`cv-exp-start-${index}`}>Début</FieldLabel>
                            <Input {...field} id={`cv-exp-start-${index}`} type="date" />
                          </Field>
                        )}
                      />
                      <Controller
                        name={`experiences.${index}.endedOn`}
                        control={form.control}
                        render={({ field }) => (
                          <Field>
                            <FieldLabel htmlFor={`cv-exp-end-${index}`}>Fin</FieldLabel>
                            <Input {...field} id={`cv-exp-end-${index}`} type="date" />
                            <FieldDescription>Vide si vous y êtes encore.</FieldDescription>
                          </Field>
                        )}
                      />
                    </div>

                    <Controller
                      name={`experiences.${index}.description`}
                      control={form.control}
                      render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <FieldLabel htmlFor={`cv-exp-desc-${index}`}>Ce que vous y faisiez</FieldLabel>
                          <Textarea {...field} id={`cv-exp-desc-${index}`} rows={3} aria-invalid={fieldState.invalid} />
                          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                        </Field>
                      )}
                    />
                  </FieldGroup>
                </div>
              ))}

              <Button
                type="button"
                variant="outline"
                disabled={experiences.fields.length >= 20}
                onClick={() =>
                  experiences.append({
                    title: "",
                    employer: "",
                    location: "",
                    startedOn: "",
                    endedOn: "",
                    description: "",
                  })
                }
              >
                <Plus className="size-4" />
                Ajouter une expérience
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="cartes">
          <CvCredentials control={form.control} />
        </TabsContent>

        <TabsContent value="formation">
          <Card>
            <CardHeader>
              <CardTitle>Formation</CardTitle>
              <CardDescription>Diplômes, attestations, cours suivis.</CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {education.fields.length === 0 && (
                <p className="text-sm text-muted-foreground">Aucune formation inscrite.</p>
              )}

              {education.fields.map((row, index) => (
                <div key={row.id} className="rounded-lg border border-border p-3">
                  <FieldGroup>
                    <div className="flex items-start gap-3">
                      <Controller
                        name={`education.${index}.program`}
                        control={form.control}
                        render={({ field, fieldState }) => (
                          <Field data-invalid={fieldState.invalid} className="flex-1">
                            <FieldLabel htmlFor={`cv-edu-program-${index}`}>
                              Formation
                              <RequiredMark />
                            </FieldLabel>
                            <Input
                              {...field}
                              id={`cv-edu-program-${index}`}
                              placeholder={ex("DEP Charpenterie-menuiserie")}
                              aria-invalid={fieldState.invalid}
                            />
                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                          </Field>
                        )}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="mt-6"
                        onClick={() => education.remove(index)}
                        aria-label={`Retirer la formation ${index + 1}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Controller
                        name={`education.${index}.school`}
                        control={form.control}
                        render={({ field }) => (
                          <Field>
                            <FieldLabel htmlFor={`cv-edu-school-${index}`}>Établissement</FieldLabel>
                            <Input {...field} id={`cv-edu-school-${index}`} placeholder={ex("CFP de Lévis")} />
                          </Field>
                        )}
                      />
                      <Controller
                        name={`education.${index}.completedYear`}
                        control={form.control}
                        render={({ field, fieldState }) => (
                          <Field data-invalid={fieldState.invalid}>
                            <FieldLabel htmlFor={`cv-edu-year-${index}`}>Année</FieldLabel>
                            <Input
                              {...field}
                              id={`cv-edu-year-${index}`}
                              inputMode="numeric"
                              placeholder={ex("2014")}
                              aria-invalid={fieldState.invalid}
                            />
                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                          </Field>
                        )}
                      />
                    </div>
                  </FieldGroup>
                </div>
              ))}

              <Button
                type="button"
                variant="outline"
                disabled={education.fields.length >= 10}
                onClick={() => education.append({ program: "", school: "", completedYear: "", notes: "" })}
              >
                <GraduationCap className="size-4" />
                Ajouter une formation
              </Button>
            </CardContent>

          </Card>
        </TabsContent>

        <TabsContent value="langues">
          <CvLanguages control={form.control} />
        </TabsContent>
      </Tabs>
      </fieldset>

      {!employeeId && (
        <p className="text-sm text-muted-foreground">
          Les entreprises qui vous emploient sur Vexta voient ce CV dans votre fiche d&apos;employé, tel que vous le
          tenez ici.
        </p>
      )}

      {!readOnly && (
        <div className="flex justify-end">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending && <Spinner />}
            {employeeId ? "Enregistrer le CV" : "Enregistrer mon CV"}
          </Button>
        </div>
      )}
    </form>
  );
}
