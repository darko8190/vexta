"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { RequiredMark } from "@/components/ui/required-mark";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import { ClientPicker } from "@/components/clients/client-picker";
import { ProjectPicker } from "@/components/invoices/project-picker";
import { SupplierFormSheet } from "@/components/purchasing/supplier-form-sheet";
import { EmployeePicker } from "@/components/team/employee-picker";
import { useDeliveryAddress, useSavePurchaseOrder, useSuppliersQuery } from "@/hooks/use-suppliers";
import { useWarehousesQuery } from "@/hooks/use-warehouses";
import { ApiError } from "@/lib/api";
import { ex } from "@/lib/placeholders";
import type { DeliveryAddress, DeliveryPlace, PurchaseOrder, PurchaseOrderDetail, SavePurchaseOrderValues } from "@/lib/types";

export const deliveryPlaceLabels: Record<DeliveryPlace, string> = {
  SiegeSocial: "Au siège social",
  Entrepot: "À l'entrepôt",
  Projet: "Sur le projet",
  Autre: "Autre",
};
const places = Object.keys(deliveryPlaceLabels) as DeliveryPlace[];

/** "18,45" and "18.45" both. Empty is null. */
function parseAmount(value: string): number | null | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : "invalid";
}

/**
 * What an order's own fields send back, unchanged: the Produits tab saves its lines through
 * the same request, and must not clear the delivery address while it does.
 */
export function purchaseOrderValues(order: PurchaseOrder): Omit<SavePurchaseOrderValues, "lines"> {
  return {
    supplierId: order.supplierId,
    projectId: order.projectId,
    orderedOn: order.orderedOn,
    expectedOn: order.expectedOn,
    reference: order.reference,
    note: order.note,
    desiredOn: order.desiredOn ?? null,
    clientId: order.clientId ?? null,
    responsibleEmployeeId: order.responsibleEmployeeId ?? null,
    deliveryPlace: order.deliveryPlace ?? "SiegeSocial",
    deliveryWarehouseId: order.deliveryWarehouseId ?? null,
    deliveryLine1: order.deliveryLine1 ?? null,
    deliveryCity: order.deliveryCity ?? null,
    deliveryProvince: order.deliveryProvince ?? null,
    deliveryPostalCode: order.deliveryPostalCode ?? null,
    deliveryCountry: order.deliveryCountry ?? null,
    deliveryNote: order.deliveryNote ?? null,
    expectedSubtotal: order.expectedSubtotal ?? null,
  };
}

/**
 * An order's own fields: who it is from, who and what it is for, where it goes. The products
 * are added afterwards, in the order's Produits tab — a new order opens there once it is saved.
 */
export function PurchaseOrderSheet({
  open,
  onOpenChange,
  detail,
  defaultSupplierId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail?: PurchaseOrderDetail;
  /** Opened from a supplier's file: a new order is theirs until somebody says otherwise. */
  defaultSupplierId?: string;
}) {
  const router = useRouter();
  const order = detail?.order;
  const isEditing = Boolean(order);
  const save = useSavePurchaseOrder();
  const lookup = useDeliveryAddress();
  const { data: suppliers } = useSuppliersQuery("");
  const { data: warehouses } = useWarehousesQuery();

  const [supplierId, setSupplierId] = useState(order?.supplierId ?? defaultSupplierId ?? "");
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [projectId, setProjectId] = useState(order?.projectId ?? "");
  const [clientId, setClientId] = useState(order?.clientId ?? "");
  const [desiredOn, setDesiredOn] = useState(order?.desiredOn ?? "");
  const [reference, setReference] = useState(order?.reference ?? "");
  const [responsible, setResponsible] = useState(order?.responsibleEmployeeId ?? "");
  const [place, setPlace] = useState<DeliveryPlace>(order?.deliveryPlace ?? "SiegeSocial");
  const [warehouseId, setWarehouseId] = useState(order?.deliveryWarehouseId ?? "");
  const [address, setAddress] = useState<DeliveryAddress>({
    line1: order?.deliveryLine1 ?? "",
    city: order?.deliveryCity ?? "",
    province: order?.deliveryProvince ?? "",
    postalCode: order?.deliveryPostalCode ?? "",
    country: order?.deliveryCountry ?? "",
  });
  const [deliveryNote, setDeliveryNote] = useState(order?.deliveryNote ?? "");
  const [subtotal, setSubtotal] = useState(order?.expectedSubtotal != null ? String(order.expectedSubtotal).replace(".", ",") : "");
  const [note, setNote] = useState(order?.note ?? "");

  /** Puts the address the place stands for in the fields, which stay editable. */
  function fill(next: { place: DeliveryPlace; warehouseId?: string; projectId?: string }) {
    if (next.place === "Autre") return;
    lookup.mutate(next, {
      onSuccess: (found) =>
        setAddress({
          line1: found.line1 ?? "",
          city: found.city ?? "",
          province: found.province ?? "",
          postalCode: found.postalCode ?? "",
          country: found.country ?? "",
        }),
    });
  }

  // A new order starts at the head office, with its address already in the fields.
  const filled = useRef(false);
  useEffect(() => {
    if (!open || isEditing || filled.current) return;
    filled.current = true;
    lookup.mutate(
      { place: "SiegeSocial" },
      {
        onSuccess: (found) =>
          setAddress({
            line1: found.line1 ?? "",
            city: found.city ?? "",
            province: found.province ?? "",
            postalCode: found.postalCode ?? "",
            country: found.country ?? "",
          }),
      },
    );
  }, [open, isEditing, lookup]);

  function choosePlace(next: DeliveryPlace) {
    setPlace(next);
    if (next === "Entrepot") {
      const first = warehouseId || (warehouses ?? []).find((w) => w.isDefault)?.id || (warehouses ?? [])[0]?.id || "";
      setWarehouseId(first);
      if (first) fill({ place: next, warehouseId: first });
    } else if (next === "Projet") {
      if (projectId) fill({ place: next, projectId });
    } else {
      fill({ place: next });
    }
  }

  async function onSubmit() {
    if (!supplierId) {
      toast.error("Choisissez le fournisseur.");
      return;
    }
    const amount = parseAmount(subtotal);
    if (amount === "invalid") {
      toast.error("Le sous-total s'écrit comme 1250 ou 1250,99.");
      return;
    }

    try {
      const saved = await save.mutateAsync({
        id: order?.id ?? null,
        values: {
          ...(order ? purchaseOrderValues(order) : { orderedOn: null, expectedOn: null }),
          supplierId,
          projectId: projectId || null,
          clientId: clientId || null,
          desiredOn: desiredOn || null,
          reference: reference.trim() || null,
          responsibleEmployeeId: responsible || null,
          deliveryPlace: place,
          deliveryWarehouseId: place === "Entrepot" ? warehouseId || null : null,
          deliveryLine1: address.line1?.trim() || null,
          deliveryCity: address.city?.trim() || null,
          deliveryProvince: address.province?.trim() || null,
          deliveryPostalCode: address.postalCode?.trim() || null,
          deliveryCountry: address.country?.trim() || null,
          deliveryNote: deliveryNote.trim() || null,
          expectedSubtotal: amount,
          note: note.trim() || null,
          // The products are kept in the order's Produits tab: left alone here.
          lines: null,
        },
      });
      toast.success(isEditing ? "Commande enregistrée." : "Commande créée en brouillon. Ajoutez-y les produits.");
      onOpenChange(false);
      if (!isEditing) router.push(`/approvisionnement/commandes/${saved.order.id}?onglet=produits`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer cette commande.");
    }
  }

  const choices = suppliers ?? [];
  const setPart = (part: keyof DeliveryAddress) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setAddress((current) => ({ ...current, [part]: event.target.value }));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{isEditing ? `Commande ${order!.number}` : "Nouvelle commande"}</SheetTitle>
          <SheetDescription>
            {isEditing
              ? "Les produits commandés se gèrent dans l'onglet Produits."
              : "Elle part en brouillon. Les produits s'ajoutent ensuite, dans la fiche de la commande."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="order-supplier">
                  Fournisseur
                  <RequiredMark />
                </FieldLabel>
                <div className="flex gap-2">
                  <Select value={supplierId} onValueChange={(value) => setSupplierId(value ?? "")}>
                    <SelectTrigger id="order-supplier" className="w-full min-w-0">
                      <SelectValue placeholder="Choisir un fournisseur">
                        {(value: string) => choices.find((s) => s.id === value)?.name ?? "Choisir un fournisseur"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {choices.map((supplier) => (
                        <SelectItem key={supplier.id} value={supplier.id}>
                          {supplier.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Créer un fournisseur"
                    title="Créer un fournisseur"
                    onClick={() => setSupplierOpen(true)}
                  >
                    <Plus />
                  </Button>
                </div>
              </Field>

              <Field>
                <FieldLabel htmlFor="order-reference">Référence</FieldLabel>
                <Input
                  id="order-reference"
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder={ex("SOUM-4821")}
                />
                <FieldDescription>Le numéro de soumission ou de confirmation du fournisseur.</FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor="order-client">Client</FieldLabel>
                <ClientPicker id="order-client" value={clientId} onChange={setClientId} />
                <FieldDescription>Facultatif : pour qui la commande est passée.</FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor="order-project">Projet</FieldLabel>
                <ProjectPicker
                  id="order-project"
                  value={projectId}
                  onChange={(value) => {
                    setProjectId(value);
                    if (place === "Projet" && value) fill({ place: "Projet", projectId: value });
                  }}
                />
                <FieldDescription>Facultatif : une palette de vis pour la tablette n&apos;est à personne.</FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor="order-desired">Date souhaitée</FieldLabel>
                <Input id="order-desired" type="date" value={desiredOn} onChange={(event) => setDesiredOn(event.target.value)} />
              </Field>

              <Field>
                <FieldLabel htmlFor="order-responsible">Responsable de la commande</FieldLabel>
                <EmployeePicker id="order-responsible" value={responsible} onChange={setResponsible} />
              </Field>
            </div>

            <div className="space-y-3 rounded-lg border border-border p-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="order-place">Lieu de livraison</FieldLabel>
                  <Select value={place} onValueChange={(value) => value && choosePlace(value as DeliveryPlace)}>
                    <SelectTrigger id="order-place" className="w-full">
                      <SelectValue>{(value: DeliveryPlace) => deliveryPlaceLabels[value]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {places.map((value) => (
                        <SelectItem key={value} value={value}>
                          {deliveryPlaceLabels[value]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {place === "Projet" && !projectId && (
                    <FieldDescription>Choisissez le projet plus haut : son adresse se placera ici.</FieldDescription>
                  )}
                </Field>

                {place === "Entrepot" && (
                  <Field>
                    <FieldLabel htmlFor="order-warehouse">Entrepôt</FieldLabel>
                    <Select
                      value={warehouseId}
                      onValueChange={(value) => {
                        setWarehouseId(value ?? "");
                        if (value) fill({ place: "Entrepot", warehouseId: value });
                      }}
                    >
                      <SelectTrigger id="order-warehouse" className="w-full">
                        <SelectValue placeholder="Choisir un entrepôt">
                          {(value: string) => (warehouses ?? []).find((w) => w.id === value)?.name ?? "Choisir un entrepôt"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {(warehouses ?? []).map((warehouse) => (
                          <SelectItem key={warehouse.id} value={warehouse.id}>
                            {warehouse.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="order-line1">Adresse</FieldLabel>
                  <Input id="order-line1" value={address.line1 ?? ""} onChange={setPart("line1")} placeholder={ex("123, rue Principale")} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="order-city">Ville</FieldLabel>
                  <Input id="order-city" value={address.city ?? ""} onChange={setPart("city")} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="order-province">Province</FieldLabel>
                  <Input id="order-province" value={address.province ?? ""} onChange={setPart("province")} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="order-postal">Code postal</FieldLabel>
                  <Input id="order-postal" value={address.postalCode ?? ""} onChange={setPart("postalCode")} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="order-country">Pays</FieldLabel>
                  <Input id="order-country" value={address.country ?? ""} onChange={setPart("country")} />
                </Field>
              </div>
              {lookup.isPending && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Spinner /> Adresse en cours…
                </p>
              )}
            </div>

            <Field>
              <FieldLabel htmlFor="order-driver-note">Note pour le livreur</FieldLabel>
              <Textarea
                id="order-driver-note"
                rows={2}
                value={deliveryNote}
                onChange={(event) => setDeliveryNote(event.target.value)}
                placeholder={ex("Code de la barrière : 4821. Porte à l'arrière.")}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="order-subtotal">Sous-total attendu</FieldLabel>
              <Input
                id="order-subtotal"
                inputMode="decimal"
                value={subtotal}
                onChange={(event) => setSubtotal(event.target.value)}
                placeholder={ex("1 250,00")}
                className="sm:max-w-48"
              />
              <FieldDescription>Avant taxes, comme le fournisseur l&apos;a annoncé.</FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="order-note">Note</FieldLabel>
              <Textarea
                id="order-note"
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder={ex("Confirmer le prix avant l'envoi.")}
              />
            </Field>
          </FieldGroup>
        </div>

        <SheetFooter>
          <Button type="button" onClick={onSubmit} disabled={save.isPending}>
            {save.isPending && <Spinner />}
            {isEditing ? "Enregistrer" : "Créer la commande"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>

        {/* Inside the content: an inline order form must still open this one as a real sheet. */}
        <SupplierFormSheet
          open={supplierOpen}
          onOpenChange={setSupplierOpen}
          onSaved={(created) => setSupplierId(created.id)}
        />
      </SheetContent>
    </Sheet>
  );
}
