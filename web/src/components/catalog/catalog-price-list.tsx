"use client";

import { orderFulfillmentLabels, type OrderFulfillment } from "@/lib/types";

import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { BookOpen, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { RequiredMark } from "@/components/ui/required-mark";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/layout/empty-state";
import { SearchInput } from "@/components/layout/search-input";
import { api, ApiError } from "@/lib/api";
import { formatAmount } from "@/lib/money";

/** A product on a catalogue a company opened to its client, at that client's price. */
export interface ClientPrice {
  productId: string;
  number: number;
  code: string | null;
  title: string;
  categoryName: string | null;
  unit: string | null;
  description: string | null;
  listPrice: number | null;
  discountPercent: number;
  price: number | null;
}

/**
 * A catalogue at the reader's prices, with quantities and an order button when a shop slug is
 * given. Shared with a client company's Fournisseurs, which reads without ordering.
 */
export function CatalogPriceList({
  items,
  slug,
  fulfillments,
}: {
  items: ClientPrice[];
  slug: string | null;
  /** How the company sends its orders out. */
  fulfillments?: OrderFulfillment[] | null;
}) {
  const ways: OrderFulfillment[] = fulfillments && fulfillments.length > 0 ? fulfillments : ["Ramassage"];
  const [pickedWay, setPickedWay] = useState<OrderFulfillment | null>(null);
  const way = pickedWay && ways.includes(pickedWay) ? pickedWay : ways[0];
  const [address, setAddress] = useState("");
  const [search, setSearch] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter((item) =>
      [item.title, item.code, item.categoryName].some((value) => value?.toLowerCase().includes(term)),
    );
  }, [items, search]);

  const lines = items
    .map((item) => ({ item, quantity: Number((quantities[item.productId] ?? "").replace(",", ".")) }))
    .filter((line) => Number.isFinite(line.quantity) && line.quantity > 0);
  const total = lines.reduce((sum, line) => sum + (line.item.price ?? 0) * line.quantity, 0);

  const place = useMutation({
    mutationFn: () =>
      api.post<{ number: string; message: string; paymentUrl: string | null }>("boutique/commandes", {
        slug,
        lines: lines.map((line) => ({ productId: line.item.productId, quantity: line.quantity })),
        note: note.trim() || null,
        fulfillment: way,
        deliveryAddress: way !== "Ramassage" ? address.trim() || null : null,
      }),
  });

  async function order() {
    if (way !== "Ramassage" && !address.trim()) {
      toast.error("Indiquez l'adresse de livraison.");
      return;
    }
    try {
      const result = await place.mutateAsync();
      if (result.paymentUrl) {
        window.location.href = result.paymentUrl;
        return;
      }
      toast.success(result.message || `Commande ${result.number} envoyée.`);
      setQuantities({});
      setNote("");
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Impossible de passer la commande.");
    }
  }

  if (items.length === 0) {
    return <EmptyState icon={BookOpen} title="Aucun produit" description="Ce catalogue est vide pour l'instant." />;
  }

  return (
    <div className="space-y-4">
      <SearchInput value={search} onChange={setSearch} placeholder="Chercher un produit…" />
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {shown.map((item) => (
          <li key={item.productId} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <span className="font-medium text-foreground">{item.title}</span>
              <span className="block text-xs text-muted-foreground">
                {[item.code, item.categoryName, item.unit].filter(Boolean).join(" · ")}
              </span>
            </div>
            <div className="text-right">
              <span className="block font-medium tabular-nums text-foreground">
                {item.price == null ? "Prix sur demande" : formatAmount(item.price)}
              </span>
              {item.listPrice != null && item.price != null && item.price !== item.listPrice && (
                <span className="text-xs text-muted-foreground tabular-nums line-through">{formatAmount(item.listPrice)}</span>
              )}
            </div>
            {slug && item.price != null && (
              <Input
                aria-label={`Quantité de ${item.title}`}
                inputMode="decimal"
                placeholder="Qté"
                value={quantities[item.productId] ?? ""}
                onChange={(event) => setQuantities((current) => ({ ...current, [item.productId]: event.target.value }))}
                className="h-9 w-20 text-right tabular-nums"
              />
            )}
          </li>
        ))}
      </ul>

      {slug && lines.length > 0 && (
        <div className="space-y-3 rounded-lg border border-border bg-card p-4">
          <p className="text-sm text-foreground">
            {lines.length} produit{lines.length > 1 ? "s" : ""} · <span className="font-semibold tabular-nums">{formatAmount(total)}</span>{" "}
            avant taxes
          </p>
          {ways.length > 1 && (
            <Field>
              <FieldLabel>Comment recevoir votre commande</FieldLabel>
              <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
                {ways.map((item) => (
                  <button
                    key={item}
                    type="button"
                    role="radio"
                    aria-checked={way === item}
                    onClick={() => setPickedWay(item)}
                    className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                      way === item ? "border-primary bg-primary/5 font-medium" : "border-border hover:bg-muted/40"
                    }`}
                  >
                    {orderFulfillmentLabels[item]}
                  </button>
                ))}
              </div>
            </Field>
          )}
          {ways.length === 1 && (
            <p className="text-sm text-muted-foreground">{orderFulfillmentLabels[way]}</p>
          )}
          {way !== "Ramassage" && (
            <Field>
              <FieldLabel htmlFor="catalog-address">
                Adresse de livraison
                <RequiredMark />
              </FieldLabel>
              <Textarea id="catalog-address" rows={2} value={address} onChange={(event) => setAddress(event.target.value)} />
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="catalog-note">Note pour l&apos;entreprise</FieldLabel>
            <Textarea id="catalog-note" rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <div className="flex justify-end">
            <Button onClick={() => void order()} disabled={place.isPending}>
              {place.isPending ? <Spinner /> : <ShoppingCart />}
              Passer la commande
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
