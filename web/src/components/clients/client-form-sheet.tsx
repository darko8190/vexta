"use client";

import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import * as z from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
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
import { CountrySelect, SubdivisionField } from "@/components/addresses/country-field";
import { useClientContactsQuery, useCreateClient, useUpdateClient } from "@/hooks/use-clients";
import { defaultCountryName, isKnownSubdivision, subdivisionLabel } from "@/lib/geo";
import { ApiError } from "@/lib/api";
import { clientStatusLabels } from "@/lib/labels";
import { formatClientNumber, type ClientRecord, type ClientStatus } from "@/lib/types";
import { ex } from "@/lib/placeholders";
import { cn } from "@/lib/utils";

const formSchema = z
  .object({
    // Empty until somebody answers: the form below depends on it, and a default would let a
    // particulier be saved as a company without anyone having been asked.
    type: z.enum(["Particulier", "Entreprise", ""]).refine((v) => v !== "", "Choisissez le type de client."),
    companyName: z.string().trim().max(200, "200 caractères maximum."),
    firstName: z.string().trim().max(100, "100 caractères maximum."),
    lastName: z.string().trim().max(100, "100 caractères maximum."),
    phone: z.string().trim().max(40, "40 caractères maximum."),
    email: z.string().trim().max(256).refine((v) => v === "" || z.string().email().safeParse(v).success, "Courriel invalide."),
    line1: z.string().trim().max(200, "200 caractères maximum."),
    apartment: z.string().trim().max(40, "40 caractères maximum."),
    city: z.string().trim().max(120, "120 caractères maximum."),
    postalCode: z.string().trim().max(20, "20 caractères maximum."),
    province: z.string().trim(),
    country: z.string().trim().max(80, "80 caractères maximum."),
    isTaxExempt: z.boolean(),
    status: z.enum(["Prospect", "Client", "Ancien"]),
    billingContactId: z.string(),
  })
  // A company has to be named; a person does not.
  .refine((v) => v.type !== "Entreprise" || v.companyName.length > 0, {
    message: "Le nom d'entreprise est requis.",
    path: ["companyName"],
  })
  // For a particulier these fields are the name, so they are required. For an entreprise they
  // are whoever you call there, which you may not know yet.
  .refine((v) => v.type !== "Particulier" || v.firstName.length > 0, {
    message: "Le prénom est requis.",
    path: ["firstName"],
  })
  .refine((v) => v.type !== "Particulier" || v.lastName.length > 0, {
    message: "Le nom est requis.",
    path: ["lastName"],
  })
  // An address is optional, but a half-filled one would print wrong on an invoice.
  .refine((v) => v.line1 === "" || v.city.length > 0, {
    message: "La ville est requise avec une adresse.",
    path: ["city"],
  })
  .refine((v) => v.line1 === "" || v.postalCode.length > 0, {
    message: "Le code postal est requis avec une adresse.",
    path: ["postalCode"],
  });

/** What the fields hold: the type may still be unanswered. */
type FormInput = z.input<typeof formSchema>;
/** What a valid form gives: the type is one of the two. */
type FormValues = z.output<typeof formSchema>;

function toFormValues(client?: ClientRecord): FormInput {
  return {
    type: client?.type ?? "",
    companyName: client?.companyName ?? "",
    firstName: client?.firstName ?? "",
    lastName: client?.lastName ?? "",
    phone: client?.phone ?? "",
    email: client?.email ?? "",
    line1: client?.primaryAddress?.line1 ?? "",
    apartment: client?.primaryAddress?.apartment ?? "",
    city: client?.primaryAddress?.city ?? "",
    postalCode: client?.primaryAddress?.postalCode ?? "",
    province: client?.primaryAddress?.province ?? "Québec",
    country: client?.primaryAddress?.country ?? defaultCountryName,
    isTaxExempt: client?.isTaxExempt ?? false,
    // Client, not Prospect: most records are typed in because work is about to start, and a
    // default that has to be corrected on nine files out of ten is the wrong default.
    status: client?.status ?? "Client",
    // Empty is the person on the record: the particulier, or the main contact typed in above.
    billingContactId: client?.billingContactId ?? "",
  };
}

/** Base UI needs a value for every item, and "" is not one. */
const MAIN_PERSON = "fiche";

export function ClientFormSheet({
  open,
  onOpenChange,
  client,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client?: ClientRecord;
  /** Called with the new client, so a picker that opened this sheet can select it. */
  onCreated?: (client: ClientRecord) => void;
}) {
  const isEditing = Boolean(client);
  const create = useCreateClient();
  const update = useUpdateClient();
  const pending = create.isPending || update.isPending;

  const form = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toFormValues(client),
  });

  useEffect(() => {
    if (open) form.reset(toFormValues(client));
  }, [open, client, form]);

  const type = useWatch({ control: form.control, name: "type" });
  // The province field below is a list for some countries and a text box for the others.
  const country = useWatch({ control: form.control, name: "country" });
  const firstName = useWatch({ control: form.control, name: "firstName" });
  const lastName = useWatch({ control: form.control, name: "lastName" });

  // The other people at this client, once it exists. A new client has none yet, so the only
  // choice is the person typed in on this form — which is the default the field starts on.
  const { data: contacts } = useClientContactsQuery(client?.id ?? "");
  const mainPerson = `${firstName} ${lastName}`.trim();

  async function onSubmit(values: FormValues) {
    const payload = {
      type: values.type,
      companyName: values.type === "Entreprise" ? values.companyName : null,
      firstName: values.firstName,
      lastName: values.lastName,
      email: values.email || null,
      phone: values.phone || null,
      isTaxExempt: values.isTaxExempt,
      status: values.status,
      billingContactId: values.billingContactId || null,
      primaryAddress: values.line1
        ? {
            line1: values.line1,
            apartment: values.apartment || null,
            city: values.city,
            province: values.province || null,
            postalCode: values.postalCode,
            country: values.country || defaultCountryName,
          }
        : null,
    };

    try {
      if (client) {
        await update.mutateAsync({ id: client.id, values: payload });
      } else {
        // Saved first and handed over after, on two lines on purpose. Written as
        // onCreated?.(await ...), the optional call skips evaluating its argument when no
        // callback was passed -- so the record was never sent, and the success message showed
        // anyway. That is every create from outside a picker.
        const created = await create.mutateAsync(payload);
        onCreated?.(created);
      }
      toast.success(isEditing ? "Client mis à jour." : "Client créé.");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer ce client.");
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{isEditing ? "Modifier le client" : "Nouveau client"}</SheetTitle>
          <SheetDescription>
            {isEditing && client
              ? `Numéro ${formatClientNumber(client.number)} — attribué automatiquement et jamais réutilisé.`
              : "Le numéro est attribué automatiquement à la création."}
          </SheetDescription>
        </SheetHeader>

        <form
          id="client-form"
          className="flex-1 overflow-y-auto px-4"
          // Stops here rather than bubbling. This sheet is opened from inside another form —
          // the project form, through the picker — and although the portal puts it elsewhere in
          // the page, React still routes the submit up its own tree to that outer form. The
          // outer form then saved and closed on a press meant for this one.
          onSubmit={(event) => {
            event.stopPropagation();
            return form.handleSubmit(onSubmit)(event);
          }}
          noValidate
        >
          <FieldGroup>
            <Controller
              name="type"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel id="client-type-label">
                    Type de client
                    <RequiredMark />
                  </FieldLabel>
                  <div role="radiogroup" aria-labelledby="client-type-label" className="grid grid-cols-2 gap-2">
                    {(["Particulier", "Entreprise"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={field.value === option}
                        onClick={() => field.onChange(option)}
                        className={cn(
                          "h-10 rounded-lg border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                          field.value === option
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border hover:bg-muted/40",
                        )}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    !type && <FieldDescription>Le reste du formulaire s&apos;ouvre une fois le type choisi.</FieldDescription>
                  )}
                </Field>
              )}
            />

            {type && (
              <>
            <Controller
              name="status"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="client-status">État</FieldLabel>
                  <Select
                    value={field.value}
                    onValueChange={(value) => field.onChange((value ?? "Client") as ClientStatus)}
                  >
                    <SelectTrigger id="client-status" className="w-full">
                      {/* The stored value is the enum name, which happens to read well for two
                          of the three. Formatted anyway, so "Ancien" shows as "Ancien client". */}
                      <SelectValue>
                        {(value: ClientStatus) => clientStatusLabels[value]}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Prospect">Prospect</SelectItem>
                      <SelectItem value="Client">Client</SelectItem>
                      <SelectItem value="Ancien">Ancien client</SelectItem>
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    Aucun des trois ne bloque quoi que ce soit : un prospect se soumissionne, et
                    un ancien client qui rappelle redevient client. Pour fermer la porte, c&apos;est
                    le cadenas sur sa fiche.
                  </FieldDescription>
                </Field>
              )}
            />

            {type === "Entreprise" && (
              <Controller
                name="companyName"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="client-company">
                    Nom d&apos;entreprise
                    <RequiredMark />
                  </FieldLabel>
                    <Input {...field} id="client-company" placeholder={ex("Constructions ABC")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                name="firstName"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="client-firstname">
                    {type === "Entreprise" ? "Prénom du contact" : "Prénom"}
                    {type === "Particulier" && <RequiredMark />}
                  </FieldLabel>
                    <Input {...field} id="client-firstname" placeholder={ex("Marie")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                name="lastName"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="client-lastname">
                    {type === "Entreprise" ? "Nom du contact" : "Nom"}
                    {type === "Particulier" && <RequiredMark />}
                  </FieldLabel>
                    <Input {...field} id="client-lastname" placeholder={ex("Roy")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </div>
            {type === "Entreprise" && (
              <FieldDescription>
                La personne à joindre chez ce client. Avec son nom, elle devient son premier
                contact, choisi d&apos;office sur ses projets. D&apos;autres contacts
                s&apos;ajoutent depuis sa fiche.
              </FieldDescription>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                name="phone"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="client-phone">Téléphone</FieldLabel>
                    <Input {...field} id="client-phone" type="tel" placeholder={ex("514 555-0199")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                name="email"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="client-email">Courriel</FieldLabel>
                    <Input {...field} id="client-email" type="email" placeholder={ex("marie@abc.ca")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </div>

            <Controller
              name="billingContactId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="client-billing">Responsable facturation</FieldLabel>
                  <Select
                    value={field.value || MAIN_PERSON}
                    onValueChange={(value: string | null) =>
                      field.onChange(!value || value === MAIN_PERSON ? "" : value)
                    }
                  >
                    <SelectTrigger id="client-billing" className="w-full">
                      <SelectValue>
                        {(value: string) =>
                          value === MAIN_PERSON
                            ? mainPerson || (type === "Entreprise" ? "Le contact principal" : "Le client")
                            : (() => {
                                const contact = contacts?.find((c) => c.id === value);
                                return contact ? `${contact.firstName} ${contact.lastName}` : "Chargement…";
                              })()
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={MAIN_PERSON}>
                        {mainPerson || (type === "Entreprise" ? "Le contact principal" : "Le client")}
                        <span className="text-muted-foreground">
                          {type === "Entreprise" ? " — contact principal" : " — le client"}
                        </span>
                      </SelectItem>
                      {(contacts ?? []).map((contact) => (
                        <SelectItem key={contact.id} value={contact.id}>
                          {contact.firstName} {contact.lastName}
                          {contact.role && <span className="text-muted-foreground"> — {contact.role}</span>}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    {isEditing
                      ? "La personne à qui vont les factures. Elle est proposée en premier à l'envoi."
                      : "Par défaut, la personne inscrite ci-dessus. Les autres contacts s'ajoutent depuis la fiche, et peuvent ensuite être choisis ici."}
                  </FieldDescription>
                </Field>
              )}
            />

            <Separator />

            <Controller
              name="line1"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="client-line1">Adresse</FieldLabel>
                  <Input {...field} id="client-line1" placeholder={ex("1200 rue Principale")} aria-invalid={fieldState.invalid} />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    <FieldDescription>Facultative. D&apos;autres adresses s&apos;ajoutent depuis la fiche du client.</FieldDescription>
                  )}
                </Field>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Controller
                name="city"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="client-city">Ville</FieldLabel>
                    <Input {...field} id="client-city" placeholder={ex("Québec")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                name="apartment"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="client-apartment">Appart.</FieldLabel>
                    <Input {...field} id="client-apartment" placeholder={ex("4B")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                name="postalCode"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="client-postal">Code postal</FieldLabel>
                    <Input {...field} id="client-postal" placeholder={ex("G1R 2B5")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                name="country"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="client-country">Pays</FieldLabel>
                    <CountrySelect
                      id="client-country"
                      value={field.value}
                      onChange={(next) => {
                        field.onChange(next);
                        // The province list belongs to the country, so a province the new one
                        // does not have cannot be allowed to stay behind on the record.
                        if (!isKnownSubdivision(next, form.getValues("province"))) {
                          form.setValue("province", "");
                        }
                      }}
                      invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </div>

            <Controller
              name="province"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="client-province">{subdivisionLabel(country)}</FieldLabel>
                  <SubdivisionField
                    id="client-province"
                    value={field.value}
                    onChange={field.onChange}
                    countryName={country}
                  />
                </Field>
              )}
            />

            <Separator />

            <Controller
              name="isTaxExempt"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <div className="flex items-center gap-3">
                    <Checkbox
                      id="client-tax-exempt"
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                    <FieldLabel htmlFor="client-tax-exempt" className="font-normal">
                      Non taxable
                    </FieldLabel>
                  </div>
                  <FieldDescription>
                    Les projets et les factures de ce client seront créés avec la case « non
                    taxable » déjà cochée. Chacun reste modifiable.
                  </FieldDescription>
                </Field>
              )}
            />
              </>
            )}
          </FieldGroup>
        </form>

        <SheetFooter>
          <Button type="submit" form="client-form" disabled={pending}>
            {pending && <Spinner />}
            {isEditing ? "Enregistrer" : "Créer le client"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
