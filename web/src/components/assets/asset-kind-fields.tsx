"use client";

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
import { Textarea } from "@/components/ui/textarea";
import { assetKindGroups, assetKinds } from "@/lib/asset-kinds";

/** What a person types to describe something they own, before it is sent. */
export interface AssetDraft {
  typeName: string | null;
  label: string;
  make: string;
  model: string;
  year: string;
  serialNumber: string;
  reference: string;
  usage: string;
  details: Record<string, string>;
  notes: string;
}

export const EMPTY_ASSET_DRAFT: AssetDraft = {
  typeName: null,
  label: "",
  make: "",
  model: "",
  year: "",
  serialNumber: "",
  reference: "",
  usage: "",
  details: {},
  notes: "",
};

/** What the API takes for a new asset, keeping only what the chosen kind asks. */
export function assetDraftPayload(draft: AssetDraft) {
  const kind = assetKinds.find((item) => item.name === draft.typeName) ?? null;
  const usage = kind?.usageUnit && draft.usage ? Number(draft.usage.replace(",", ".")) : null;
  const year = kind?.year && draft.year ? Number.parseInt(draft.year, 10) : null;
  return {
    typeName: kind?.name ?? null,
    label: draft.label.trim(),
    make: kind?.make ? draft.make.trim() || null : null,
    model: kind?.model ? draft.model.trim() || null : null,
    year: year != null && Number.isFinite(year) ? year : null,
    serialNumber: kind?.serial ? draft.serialNumber.trim() || null : null,
    reference: kind?.reference ? draft.reference.trim() || null : null,
    usage: usage != null && Number.isFinite(usage) ? usage : null,
    usageUnit: usage != null && Number.isFinite(usage) ? (kind?.usageUnit ?? null) : null,
    details: (kind?.details ?? [])
      .map((detail) => ({ label: detail.label, value: (draft.details[detail.label] ?? "").trim() }))
      .filter((detail) => detail.value),
    notes: draft.notes.trim() || null,
  };
}

/** Why the draft cannot be sent yet, or null. */
export function assetDraftProblem(draft: AssetDraft): string | null {
  if (!draft.typeName) return "Choisissez le type d'actif.";
  if (!draft.label.trim()) return "Donnez un nom à cet actif.";
  return null;
}

/**
 * The questions of « Ajouter un actif »: the kind first, then what that kind asks — a car's
 * plate and mileage, a building's year of construction and units. Shared by a person's own space
 * and the quote request, so an asset is described the same way wherever it is added.
 */
export function AssetKindFields({
  value,
  onChange,
  idPrefix = "asset",
}: {
  value: AssetDraft;
  onChange: (value: AssetDraft) => void;
  idPrefix?: string;
}) {
  const kind = assetKinds.find((item) => item.name === value.typeName) ?? null;
  const set = (change: Partial<AssetDraft>) => onChange({ ...value, ...change });
  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor={id("kind")}>
          Type
          <RequiredMark />
        </FieldLabel>
        <Select value={value.typeName} onValueChange={(next) => set({ typeName: next })}>
          <SelectTrigger id={id("kind")} className="w-full">
            <SelectValue>{(current: string | null) => current ?? "Choisir le type"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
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
          </SelectContent>
        </Select>
      </Field>

      {kind && (
        <>
          <Field>
            <FieldLabel htmlFor={id("label")}>
              Nom
              <RequiredMark />
            </FieldLabel>
            <Input
              id={id("label")}
              value={value.label}
              onChange={(event) => set({ label: event.target.value })}
              placeholder={kind.example}
            />
            <FieldDescription>Le nom que vous lui donnez, pour le reconnaître.</FieldDescription>
          </Field>
          {(kind.make || kind.model) && (
            <div className="grid grid-cols-2 gap-3">
              {kind.make && (
                <Field>
                  <FieldLabel htmlFor={id("make")}>Marque</FieldLabel>
                  <Input id={id("make")} value={value.make} onChange={(event) => set({ make: event.target.value })} />
                </Field>
              )}
              {kind.model && (
                <Field>
                  <FieldLabel htmlFor={id("model")}>Modèle</FieldLabel>
                  <Input id={id("model")} value={value.model} onChange={(event) => set({ model: event.target.value })} />
                </Field>
              )}
            </div>
          )}
          {(kind.year || kind.usageUnit) && (
            <div className="grid grid-cols-2 gap-3">
              {kind.year && (
                <Field>
                  <FieldLabel htmlFor={id("year")}>{kind.year}</FieldLabel>
                  <Input
                    id={id("year")}
                    type="number"
                    inputMode="numeric"
                    value={value.year}
                    onChange={(event) => set({ year: event.target.value })}
                  />
                </Field>
              )}
              {kind.usageUnit && (
                <Field>
                  <FieldLabel htmlFor={id("usage")}>
                    {kind.usageUnit === "km" ? "Kilométrage" : "Heures d'utilisation"}
                  </FieldLabel>
                  <Input
                    id={id("usage")}
                    inputMode="decimal"
                    value={value.usage}
                    onChange={(event) => set({ usage: event.target.value })}
                    placeholder={kind.usageUnit}
                  />
                </Field>
              )}
            </div>
          )}
          {kind.serial && (
            <Field>
              <FieldLabel htmlFor={id("serial")}>{kind.serial}</FieldLabel>
              <Input
                id={id("serial")}
                value={value.serialNumber}
                onChange={(event) => set({ serialNumber: event.target.value })}
              />
            </Field>
          )}
          {kind.reference && (
            <Field>
              <FieldLabel htmlFor={id("reference")}>{kind.reference}</FieldLabel>
              <Input
                id={id("reference")}
                value={value.reference}
                onChange={(event) => set({ reference: event.target.value })}
              />
            </Field>
          )}
          {(kind.details ?? []).map((detail, index) => (
            <Field key={detail.label}>
              <FieldLabel htmlFor={id(`detail-${index}`)}>{detail.label}</FieldLabel>
              <Input
                id={id(`detail-${index}`)}
                value={value.details[detail.label] ?? ""}
                placeholder={detail.placeholder}
                onChange={(event) => set({ details: { ...value.details, [detail.label]: event.target.value } })}
              />
            </Field>
          ))}
          <Field>
            <FieldLabel htmlFor={id("notes")}>Notes</FieldLabel>
            <Textarea id={id("notes")} rows={3} value={value.notes} onChange={(event) => set({ notes: event.target.value })} />
          </Field>
        </>
      )}
    </FieldGroup>
  );
}
