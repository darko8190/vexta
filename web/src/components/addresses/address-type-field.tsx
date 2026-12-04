"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useAddressTypesQuery, useCreateAddressType, useDeleteAddressType } from "@/hooks/use-address-types";
import { ApiError } from "@/lib/api";
import { addressTypeLabels } from "@/lib/labels";
import { ex } from "@/lib/placeholders";
import type { AddressRecord, AddressType } from "@/lib/types";

/** The kinds every company has. « Autre » is gone from the list: the company names its own. */
const BUILT_IN: AddressType[] = ["Facturation", "Livraison", "SiegeSocial"];
const CUSTOM = "custom:";

/** The field's value for an address: its built-in kind, or "custom:<id>". */
export function encodeAddressType(address: Pick<AddressRecord, "type" | "customTypeId">): string {
  return address.customTypeId ? `${CUSTOM}${address.customTypeId}` : address.type;
}

/** Back to what the API takes. A company kind is stored as Autre plus its id. */
export function decodeAddressType(value: string): { type: AddressType; customTypeId: string | null } {
  return value.startsWith(CUSTOM)
    ? { type: "Autre", customTypeId: value.slice(CUSTOM.length) }
    : { type: value as AddressType, customTypeId: null };
}

/**
 * The kind of a client address: the three built in, then the company's own, added with « + »
 * without leaving the form (Chantier, Entrepôt, Chalet). One not in use can be taken off the
 * list from the same place.
 */
export function AddressTypeField({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { data: types } = useAddressTypesQuery();
  const create = useCreateAddressType();
  const remove = useDeleteAddressType();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  function label(current: string): string {
    if (current.startsWith(CUSTOM)) {
      return types?.find((type) => `${CUSTOM}${type.id}` === current)?.name ?? "Chargement…";
    }
    return addressTypeLabels[current as AddressType] ?? current;
  }

  async function add() {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const created = await create.mutateAsync(trimmed);
      onChange(`${CUSTOM}${created.id}`);
      setName("");
      setAdding(false);
      toast.success(`Type « ${created.name} » ajouté.`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'ajouter ce type.");
    }
  }

  async function drop(typeId: string, typeName: string) {
    try {
      await remove.mutateAsync(typeId);
      if (value === `${CUSTOM}${typeId}`) onChange("Facturation");
      toast.success(`Type « ${typeName} » retiré.`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de retirer ce type.");
    }
  }

  return (
    <>
      <div className="flex gap-2">
        <Select value={value} onValueChange={(next) => next && onChange(next)}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue>{(current: string) => label(current)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {BUILT_IN.map((type) => (
              <SelectItem key={type} value={type}>
                {addressTypeLabels[type]}
              </SelectItem>
            ))}
            {(types ?? []).map((type) => (
              <SelectItem key={type.id} value={`${CUSTOM}${type.id}`}>
                {type.name}
              </SelectItem>
            ))}
            {/* An address saved as « Autre » before the company could name its own keeps it
                until somebody picks something better. */}
            {value === "Autre" && <SelectItem value="Autre">{addressTypeLabels.Autre}</SelectItem>}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          aria-label="Ajouter un type d'adresse"
          aria-expanded={adding}
          onClick={() => setAdding((current) => !current)}
        >
          <Plus />
        </Button>
      </div>

      {adding && (
        <div className="mt-2 space-y-2">
          <div className="flex gap-2">
            <Input
              value={name}
              autoFocus
              onChange={(event) => setName(event.target.value)}
              placeholder={ex("Chantier")}
              aria-label="Nom du nouveau type d'adresse"
              onKeyDown={(event) => {
                // Enter adds the type instead of saving the address around it.
                if (event.key === "Enter") {
                  event.preventDefault();
                  void add();
                }
              }}
            />
            <Button type="button" onClick={() => void add()} disabled={create.isPending || !name.trim()}>
              {create.isPending && <Spinner />}
              Ajouter
            </Button>
          </div>
          {(types?.length ?? 0) > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Types ajoutés par l'entreprise">
              {types!.map((type) => (
                <li
                  key={type.id}
                  className="inline-flex items-center gap-1 rounded-full border border-border py-0.5 pr-0.5 pl-2.5 text-xs text-foreground"
                >
                  {type.name}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="rounded-full"
                    aria-label={`Retirer le type ${type.name}`}
                    disabled={remove.isPending}
                    onClick={() => void drop(type.id, type.name)}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
