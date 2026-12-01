"use client";

import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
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
import { ClientAccessControls } from "@/components/clients/client-access-controls";
import { CreatableSelect } from "@/components/layout/creatable-select";
import { FieldDescription } from "@/components/ui/field";
import { useContactRolesQuery, useSaveClientContact } from "@/hooks/use-clients";
import { ApiError } from "@/lib/api";
import type { ClientContact } from "@/lib/types";
import { ex } from "@/lib/placeholders";
import { ClientPicker } from "@/components/clients/client-picker";
import { useClientSummaryQuery } from "@/hooks/use-clients";

const formSchema = z.object({
  firstName: z.string().trim().min(1, "Le prénom est requis.").max(100, "100 caractères maximum."),
  lastName: z.string().trim().min(1, "Le nom est requis.").max(100, "100 caractères maximum."),
  role: z.string().trim().max(100, "100 caractères maximum."),
  phone: z.string().trim().max(40, "40 caractères maximum."),
  email: z
    .string()
    .trim()
    .max(256)
    .refine((v) => v === "" || z.string().email().safeParse(v).success, "Courriel invalide."),
  notes: z.string().trim().max(1000, "1000 caractères maximum."),
  linkedClientId: z.string(),
});

type FormValues = z.infer<typeof formSchema>;

function toFormValues(contact?: ClientContact): FormValues {
  return {
    firstName: contact?.firstName ?? "",
    lastName: contact?.lastName ?? "",
    role: contact?.role ?? "",
    phone: contact?.phone ?? "",
    email: contact?.email ?? "",
    notes: contact?.notes ?? "",
    linkedClientId: contact?.linkedClientId ?? "",
  };
}

export function ClientContactFormSheet({
  clientId,
  open,
  onOpenChange,
  contact,
  onSaved,
}: {
  clientId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact?: ClientContact;
  /** Told the saved contact, for a picker that opened this sheet to select it. */
  onSaved?: (contact: ClientContact) => void;
}) {
  const isEditing = Boolean(contact);
  const save = useSaveClientContact(clientId);
  const { data: roles } = useContactRolesQuery();
  const { data: clients } = useClientSummaryQuery(open);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toFormValues(contact),
  });

  useEffect(() => {
    if (open) form.reset(toFormValues(contact));
  }, [open, contact, form]);

  async function onSubmit(values: FormValues) {
    try {
      const saved = await save.mutateAsync({
        id: contact?.id,
        values: {
          firstName: values.firstName,
          lastName: values.lastName,
          role: values.role || null,
          email: values.email || null,
          phone: values.phone || null,
          notes: values.notes || null,
          linkedClientId: values.linkedClientId || null,
        },
      });
      toast.success(isEditing ? "Contact mis à jour." : "Contact ajouté.");
      onSaved?.(saved);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer ce contact.");
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{isEditing ? "Modifier le contact" : "Nouveau contact"}</SheetTitle>
          <SheetDescription>Une personne à joindre chez ce client.</SheetDescription>
        </SheetHeader>

        <form
          id="client-contact-form"
          className="flex-1 overflow-y-auto px-4"
          onSubmit={(event) => {
            // Opened from inside another form (a project's contact picker): the submit event
            // still bubbles through the React tree, and must not submit that form too.
            event.stopPropagation();
            return form.handleSubmit(onSubmit)(event);
          }}
          noValidate
        >
          <FieldGroup>
            <Controller
              name="linkedClientId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="contact-client">Ce contact est un client</FieldLabel>
                  <ClientPicker
                    id="contact-client"
                    value={field.value}
                    onChange={(value) => {
                      field.onChange(value === clientId ? "" : value);
                      const chosen = clients?.find((item) => item.id === value);
                      if (!chosen || value === clientId) return;
                      // Filled from the client's file, still editable.
                      const [first, ...rest] = chosen.name.trim().split(/\s+/);
                      if (!form.getValues("firstName")) form.setValue("firstName", first ?? "");
                      if (!form.getValues("lastName")) form.setValue("lastName", rest.join(" "));
                      if (!form.getValues("email") && chosen.email) form.setValue("email", chosen.email);
                    }}
                  />
                  <FieldDescription>
                    Facultatif. Lié, ce client verra aussi celui-ci dans ses propres contacts. Sans choix, un
                    courriel identique à celui d&apos;un client fait le lien tout seul.
                  </FieldDescription>
                </Field>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                name="firstName"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="contact-firstname">
                      Prénom
                      <RequiredMark />
                    </FieldLabel>
                    <Input {...field} id="contact-firstname" placeholder={ex("Jean")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                name="lastName"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="contact-lastname">
                      Nom
                      <RequiredMark />
                    </FieldLabel>
                    <Input {...field} id="contact-lastname" placeholder={ex("Lavoie")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </div>

            <Controller
              name="role"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="contact-role">Rôle</FieldLabel>
                  <CreatableSelect
                    id="contact-role"
                    value={field.value}
                    onChange={field.onChange}
                    options={roles ?? []}
                    emptyLabel="Aucun rôle"
                    addLabel="Ajouter un rôle"
                    addPlaceholder={ex("Surintendant")}
                  />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                name="phone"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="contact-phone">Téléphone</FieldLabel>
                    <Input {...field} id="contact-phone" type="tel" placeholder={ex("514 555-0188")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                name="email"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="contact-email">Courriel</FieldLabel>
                    <Input {...field} id="contact-email" type="email" placeholder={ex("jean@abc.ca")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            </div>

            <Controller
              name="notes"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="contact-notes">Notes</FieldLabel>
                  <Textarea {...field} id="contact-notes" rows={3} aria-invalid={fieldState.invalid} />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
          </FieldGroup>
        </form>

        {/* Outside the form on purpose: these buttons act on their own, at once, and inside the
            form they would also submit it. Only for a contact that exists — there is nobody to
            invite before the contact is saved. */}
        {contact && (
          <div className="space-y-2 px-4 pb-2">
            <Field>
              <FieldLabel>Accès au portail</FieldLabel>
              <ClientAccessControls
                clientId={clientId}
                contactId={contact.id}
                email={contact.email}
                name={`${contact.firstName} ${contact.lastName}`}
                access={contact.access}
              />
              <FieldDescription>
                Un contact invité devient utilisateur : il se connecte pour voir les projets et les
                factures de ce client, et rien d&apos;autre. Son courriel sert d&apos;identifiant.
              </FieldDescription>
            </Field>
          </div>
        )}

        <SheetFooter>
          <Button type="submit" form="client-contact-form" disabled={save.isPending}>
            {save.isPending && <Spinner />}
            {isEditing ? "Enregistrer" : "Ajouter le contact"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
