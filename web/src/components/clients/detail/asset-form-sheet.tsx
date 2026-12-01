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
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { AddressPicker } from "@/components/addresses/address-picker";
import { useCreateClientAsset, useUpdateClientAsset } from "@/hooks/use-client-assets";
import { useClientAssetTypesQuery, useCreateClientAssetType } from "@/hooks/use-client-asset-types";
import { ApiError } from "@/lib/api";
import { assetKindGroups, assetKinds, type AssetKind } from "@/lib/asset-kinds";
import type { ClientAsset, SaveClientAssetValues } from "@/lib/types";
import { ex } from "@/lib/placeholders";

const formSchema = z.object({
  label: z.string().trim().min(1, "Le nom est obligatoire.").max(200, "200 caractères maximum."),
  typeName: z.string(),
  make: z.string().trim().max(80, "80 caractères maximum."),
  model: z.string().trim().max(80, "80 caractères maximum."),
  year: z.string().trim(),
  serialNumber: z.string().trim().max(80, "80 caractères maximum."),
  reference: z.string().trim().max(60, "60 caractères maximum."),
  usage: z.string().trim(),
  usageUnit: z.string().trim().max(20, "20 caractères maximum."),
  details: z.record(z.string(), z.string()),
  addressId: z.string(),
  notes: z.string().trim().max(2000, "2000 caractères maximum."),
  isActive: z.boolean(),
});

type FormValues = z.infer<typeof formSchema>;

/** The kind of the list a person picks from in their own space, when the name is one of them. */
function kindOf(typeName: string): AssetKind | null {
  const lower = typeName.trim().toLowerCase();
  return lower ? (assetKinds.find((kind) => kind.name.toLowerCase() === lower) ?? null) : null;
}

/**
 * The questions only this kind asks, as the company's form shows them. « Adresse » is left out:
 * the address picker below is the real one.
 */
function detailsOf(kind: AssetKind | null) {
  return (kind?.details ?? []).filter((detail) => detail.label !== "Adresse");
}

/**
 * The kind's own answers are kept in the notes, one « Logements : 6 » line each — where a
 * person's own additions put them too. Reading them back splits them out of the notes again.
 */
function splitNotes(notes: string, kind: AssetKind | null) {
  const details: Record<string, string> = {};
  const rest: string[] = [];
  for (const line of notes.split("\n")) {
    const detail = detailsOf(kind).find((candidate) => line.startsWith(`${candidate.label} : `));
    if (detail && !(detail.label in details)) details[detail.label] = line.slice(detail.label.length + 3);
    else rest.push(line);
  }
  return { details, notes: rest.join("\n").trim() };
}

function toFormValues(asset?: ClientAsset): FormValues {
  const typeName = asset?.assetTypeName ?? "";
  const split = splitNotes(asset?.notes ?? "", kindOf(typeName));
  return {
    label: asset?.label ?? "",
    typeName,
    make: asset?.make ?? "",
    model: asset?.model ?? "",
    year: asset?.year != null ? String(asset.year) : "",
    serialNumber: asset?.serialNumber ?? "",
    reference: asset?.reference ?? "",
    usage: asset?.usage != null ? String(asset.usage) : "",
    usageUnit: asset?.usageUnit ?? "",
    details: split.details,
    addressId: asset?.addressId ?? "",
    notes: split.notes,
    isActive: asset?.isActive ?? true,
  };
}

/** Base UI needs a value for every item, and "" is not one. */
const NONE = "__aucun__";

/**
 * One of a client's assets.
 *
 * The kinds and the questions are those a person sees when they add an asset from their own
 * space — a car asks for its plate and mileage, a building for its year of construction — so an
 * asset reads the same whoever added it. A kind of the company's own that is not on that list
 * keeps every field.
 */
export function AssetFormSheet({
  open,
  onOpenChange,
  clientId,
  asset,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  asset?: ClientAsset;
  /**
   * Handed the asset that was just created, so a picker that opened this sheet can select it.
   * Not called on an edit: nothing was added to choose.
   */
  onCreated?: (asset: ClientAsset) => void;
}) {
  const isEditing = Boolean(asset);
  const create = useCreateClientAsset(clientId);
  const update = useUpdateClientAsset(clientId);
  const { data: types } = useClientAssetTypesQuery();
  const createType = useCreateClientAssetType();

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toFormValues(asset),
  });

  useEffect(() => {
    if (open) form.reset(toFormValues(asset));
  }, [open, asset, form]);

  const typeName = useWatch({ control: form.control, name: "typeName" });
  const kind = kindOf(typeName);
  /** No kind, or one of the company's own: every field, as before there was a list. */
  const shows = (flag: unknown) => (kind ? Boolean(flag) : true);
  const ownTypes = (types ?? []).filter((type) => !kindOf(type.name));

  const pending = create.isPending || update.isPending || createType.isPending;

  /** The company's type of that name, added to its list the first time it is used. */
  async function typeIdFor(name: string): Promise<string | null> {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const known = (types ?? []).find((type) => type.name.toLowerCase() === trimmed.toLowerCase());
    if (known) return known.id;
    const created = await createType.mutateAsync({ name: trimmed, icon: null });
    return created.id;
  }

  async function onSubmit(values: FormValues) {
    try {
      const chosen = kindOf(values.typeName);
      const detailLines = detailsOf(chosen)
        .map((detail) => ({ label: detail.label, value: (values.details[detail.label] ?? "").trim() }))
        .filter((detail) => detail.value)
        .map((detail) => `${detail.label} : ${detail.value}`);
      const notes = [...detailLines, ...(values.notes ? [values.notes] : [])].join("\n");
      const usageUnit = chosen ? (chosen.usageUnit ?? null) : values.usageUnit || null;
      const keep = (flag: unknown, value: string) => (chosen && !flag ? null : value || null);

      const payload: SaveClientAssetValues = {
        label: values.label,
        assetTypeId: await typeIdFor(values.typeName),
        make: keep(chosen?.make, values.make),
        model: keep(chosen?.model, values.model),
        year: chosen && !chosen.year ? null : values.year ? Number(values.year) : null,
        serialNumber: keep(chosen?.serial, values.serialNumber),
        reference: keep(chosen?.reference, values.reference),
        usage: (chosen && !chosen.usageUnit) || !values.usage ? null : Number(values.usage.replace(",", ".")),
        usageUnit: values.usage ? usageUnit : null,
        addressId: values.addressId || null,
        notes: notes || null,
        isActive: values.isActive,
      };

      if (asset) {
        await update.mutateAsync({ id: asset.id, values: payload });
        toast.success("Actif enregistré.");
      } else {
        const created = await create.mutateAsync(payload);
        toast.success("Actif ajouté.");
        onCreated?.(created);
      }
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer cet actif.");
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{isEditing ? "Modifier l'actif" : "Nouvel actif"}</SheetTitle>
          <SheetDescription>
            Ce sur quoi vous travaillez chez ce client : un véhicule, un bâtiment, un appareil.
          </SheetDescription>
        </SheetHeader>

        <form
          id="asset-form"
          className="flex-1 overflow-y-auto px-4"
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
        >
          <FieldGroup>
            <Controller
              name="typeName"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="asset-type">Type</FieldLabel>
                  <Select
                    value={field.value || NONE}
                    onValueChange={(next) => field.onChange(!next || next === NONE ? "" : next)}
                  >
                    <SelectTrigger id="asset-type" className="w-full">
                      <SelectValue>{(current: string) => (current === NONE ? "Choisir le type" : current)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Aucun type</SelectItem>
                      {assetKindGroups.map((group) => (
                        <SelectGroup key={group}>
                          <SelectLabel>{group}</SelectLabel>
                          {assetKinds
                            .filter((item) => item.group === group)
                            .map((item) => (
                              <SelectItem key={item.name} value={item.name}>
                                {item.name}
                              </SelectItem>
                            ))}
                        </SelectGroup>
                      ))}
                      {ownTypes.length > 0 && (
                        <SelectGroup>
                          <SelectLabel>Vos types</SelectLabel>
                          {ownTypes.map((type) => (
                            <SelectItem key={type.id} value={type.name}>
                              {type.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      )}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    La même liste que vos clients quand ils ajoutent un actif : les questions suivent le type.
                  </FieldDescription>
                </Field>
              )}
            />

            <Controller
              name="label"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="asset-label">
                    Nom
                    <RequiredMark />
                  </FieldLabel>
                  <Input
                    {...field}
                    id="asset-label"
                    placeholder={kind?.example ?? ex("Corolla bleue de Monsieur Roy")}
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    <FieldDescription>Comme vous l&apos;appelez au comptoir.</FieldDescription>
                  )}
                </Field>
              )}
            />

            {(shows(kind?.make) || shows(kind?.model)) && (
              <div className="grid grid-cols-2 gap-3">
                {shows(kind?.make) && (
                  <Controller
                    name="make"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="asset-make">Marque</FieldLabel>
                        <Input {...field} id="asset-make" aria-invalid={fieldState.invalid} />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                )}
                {shows(kind?.model) && (
                  <Controller
                    name="model"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="asset-model">Modèle</FieldLabel>
                        <Input {...field} id="asset-model" aria-invalid={fieldState.invalid} />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                )}
              </div>
            )}

            {(shows(kind?.year) || shows(kind?.usageUnit)) && (
              <div className="grid grid-cols-2 gap-3">
                {shows(kind?.year) && (
                  <Controller
                    name="year"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="asset-year">{kind?.year ?? "Année"}</FieldLabel>
                        <Input
                          {...field}
                          id="asset-year"
                          type="number"
                          inputMode="numeric"
                          min="1900"
                          aria-invalid={fieldState.invalid}
                        />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                )}
                {shows(kind?.usageUnit) && (
                  <Controller
                    name="usage"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="asset-usage">
                          {kind?.usageUnit === "km"
                            ? "Kilométrage"
                            : kind?.usageUnit === "heures"
                              ? "Heures d'utilisation"
                              : "Usage"}
                        </FieldLabel>
                        <Input
                          {...field}
                          id="asset-usage"
                          inputMode="decimal"
                          placeholder={kind?.usageUnit ?? ex("142000")}
                          aria-invalid={fieldState.invalid}
                        />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                )}
              </div>
            )}

            {!kind && (
              <Controller
                name="usageUnit"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="asset-usage-unit">Unité de l&apos;usage</FieldLabel>
                    <Input {...field} id="asset-usage-unit" placeholder={ex("km")} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            )}

            {shows(kind?.serial) && (
              <Controller
                name="serialNumber"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="asset-serial">{kind?.serial ?? "Numéro de série"}</FieldLabel>
                    <Input
                      {...field}
                      id="asset-serial"
                      placeholder={kind ? undefined : ex("NIV, numéro de série")}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
            )}

            {shows(kind?.reference) && (
              <Controller
                name="reference"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="asset-reference">{kind?.reference ?? "Référence"}</FieldLabel>
                    <Input
                      {...field}
                      id="asset-reference"
                      placeholder={kind ? undefined : ex("Plaque, numéro d'unité")}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid ? (
                      <FieldError errors={[fieldState.error]} />
                    ) : (
                      !kind && <FieldDescription>L&apos;autre numéro par lequel vous le cherchez.</FieldDescription>
                    )}
                  </Field>
                )}
              />
            )}

            {detailsOf(kind).map((detail, index) => (
              <Controller
                key={detail.label}
                name="details"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor={`asset-detail-${index}`}>{detail.label}</FieldLabel>
                    <Input
                      id={`asset-detail-${index}`}
                      value={field.value[detail.label] ?? ""}
                      placeholder={detail.placeholder}
                      onChange={(event) => field.onChange({ ...field.value, [detail.label]: event.target.value })}
                    />
                  </Field>
                )}
              />
            ))}

            <Controller
              name="addressId"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="asset-address">Adresse</FieldLabel>
                  <AddressPicker
                    id="asset-address"
                    clientId={clientId}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Où il se trouve…"
                  />
                  <FieldDescription>Pour ce qui ne se déplace pas.</FieldDescription>
                </Field>
              )}
            />

            <Controller
              name="notes"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="asset-notes">Notes</FieldLabel>
                  <Textarea {...field} id="asset-notes" rows={3} />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />

            <Controller
              name="isActive"
              control={form.control}
              render={({ field }) => (
                <Field orientation="horizontal">
                  <Checkbox
                    id="asset-active"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                  <FieldLabel htmlFor="asset-active" className="font-normal">
                    Toujours en service
                  </FieldLabel>
                </Field>
              )}
            />
            <FieldDescription>
              Décochez-le quand il est vendu ou mis au rebut : il sort de la liste sans effacer le
              travail déjà fait dessus.
            </FieldDescription>
          </FieldGroup>
        </form>

        <SheetFooter>
          <Button type="submit" form="asset-form" disabled={pending}>
            {pending && <Spinner />}
            {isEditing ? "Enregistrer" : "Ajouter l'actif"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
