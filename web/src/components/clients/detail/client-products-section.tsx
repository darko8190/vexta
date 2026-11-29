"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Package, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { SearchInput } from "@/components/layout/search-input";
import { ProductPicker } from "@/components/invoices/product-picker";
import { useProductCategoriesQuery } from "@/hooks/use-products";
import { api, ApiError } from "@/lib/api";
import { formatAmount } from "@/lib/money";

type CatalogMode = "Tous" | "Selection" | "Categories";
type ApplyMode = "Tout" | "AnciennesMarges" | "AnciennesMargesEtEcart";

interface CatalogItem {
  productId: string;
  number: number;
  code: string | null;
  title: string;
  categoryName: string | null;
  unit: string | null;
  sellingPrice: number | null;
  discountPercent: number;
  clientPrice: number | null;
}

interface ClientCatalog {
  exists: boolean;
  isEnabled: boolean;
  mode: CatalogMode;
  categoryIds: string[];
  defaultDiscountPercent: number;
  items: CatalogItem[];
}

const modeLabels: Record<CatalogMode, string> = {
  Tous: "Tous les produits",
  Selection: "Seulement certains produits",
  Categories: "Certaines catégories",
};

const applyLabels: Record<ApplyMode | "rien", string> = {
  Tout: "À tous les produits de la liste",
  AnciennesMarges: "Seulement aux produits qui avaient l'ancien rabais",
  AnciennesMargesEtEcart: "À ceux-là, et décaler les autres de la même différence",
  rien: "Aux nouveaux produits seulement",
};

function percent(raw: string): number | null {
  const value = Number(raw.replace(",", ".").replace("%", "").trim());
  return Number.isFinite(value) ? value : null;
}

function shownPercent(value: number) {
  return String(value).replace(".", ",");
}

/**
 * The products this client may see and order, at their own prices. The list is built from the
 * choice — everything, some categories or a hand-picked selection — with a default discount,
 * then each product's discount can be typed in the list itself.
 */
export function ClientProductsSection({ clientId, canManage }: { clientId: string; canManage: boolean }) {
  const queryClient = useQueryClient();
  const key = ["clients", clientId, "catalogue"];
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: key,
    queryFn: () => api.get<ClientCatalog>(`clients/${clientId}/catalogue`),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (isError || !data) {
    return (
      <LoadErrorState
        error={error}
        title="Produits indisponibles"
        fallback="La liste de produits du client n'a pas pu être chargée."
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <CatalogEditor
      key={`${data.mode}-${data.defaultDiscountPercent}-${data.isEnabled}-${data.categoryIds.join(",")}`}
      clientId={clientId}
      catalog={data}
      canManage={canManage}
      onSaved={(next) => queryClient.setQueryData(key, next)}
      onChanged={() => queryClient.invalidateQueries({ queryKey: key })}
    />
  );
}

function CatalogEditor({
  clientId,
  catalog,
  canManage,
  onSaved,
  onChanged,
}: {
  clientId: string;
  catalog: ClientCatalog;
  canManage: boolean;
  onSaved: (catalog: ClientCatalog) => void;
  onChanged: () => void;
}) {
  const { data: categories } = useProductCategoriesQuery();
  const [enabled, setEnabled] = useState(catalog.exists ? catalog.isEnabled : true);
  const [mode, setMode] = useState<CatalogMode>(catalog.mode);
  const [categoryIds, setCategoryIds] = useState<string[]>(catalog.categoryIds);
  const [discount, setDiscount] = useState(shownPercent(catalog.defaultDiscountPercent));
  const [apply, setApply] = useState<ApplyMode | "rien">("AnciennesMarges");
  const [search, setSearch] = useState("");

  const typedDiscount = percent(discount);
  const discountChanged = catalog.exists && typedDiscount !== null && typedDiscount !== catalog.defaultDiscountPercent;
  const dirty =
    !catalog.exists ||
    enabled !== catalog.isEnabled ||
    mode !== catalog.mode ||
    categoryIds.slice().sort().join() !== catalog.categoryIds.slice().sort().join() ||
    discountChanged;

  const save = useMutation({
    mutationFn: () =>
      api.put<ClientCatalog>(`clients/${clientId}/catalogue`, {
        isEnabled: enabled,
        mode,
        categoryIds,
        defaultDiscountPercent: typedDiscount ?? 0,
        apply: discountChanged && apply !== "rien" ? apply : null,
      }),
  });

  async function submit() {
    if (typedDiscount === null) {
      toast.error("Le rabais s'écrit comme 10 ou 12,5.");
      return;
    }
    try {
      const next = await save.mutateAsync();
      onSaved(next);
      toast.success(catalog.exists ? "Produits du client enregistrés." : "Liste de produits créée.");
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Impossible d'enregistrer.");
    }
  }

  const add = useMutation({
    mutationFn: (productId: string) =>
      api.post<ClientCatalog>(`clients/${clientId}/catalogue/produits`, { productIds: [productId] }),
    onSuccess: (next) => onSaved(next),
  });

  const remove = useMutation({
    mutationFn: (productId: string) => api.delete<void>(`clients/${clientId}/catalogue/produits/${productId}`),
    onSuccess: () => onChanged(),
  });

  const items = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return catalog.items;
    return catalog.items.filter((item) =>
      [item.title, item.code, item.categoryName].some((value) => value?.toLowerCase().includes(term)),
    );
  }, [catalog.items, search]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-foreground">Produits pour ce client</h2>
        <p className="text-sm text-muted-foreground">
          Les produits que ce client voit et peut commander, à ses prix : un rabais sur votre prix de vente, le même
          pour toute la liste ou ajusté produit par produit.
        </p>
      </div>

      <div className="space-y-4 rounded-lg border border-border bg-card p-4">
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={enabled}
            disabled={!canManage}
            onCheckedChange={(checked) => setEnabled(checked === true)}
            className="mt-0.5"
          />
          <span>
            <span className="font-medium text-foreground">Offrir ces produits au client</span>
            <span className="block text-muted-foreground">
              Il les voit dans son espace Vexta avec ses prix, ou sous Fournisseurs s&apos;il est une entreprise sur
              Vexta, et peut commander si votre page publique accepte les commandes.
            </span>
          </span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="catalog-mode">Produits offerts</FieldLabel>
            <Select value={mode} onValueChange={(value) => value && setMode(value as CatalogMode)} disabled={!canManage}>
              <SelectTrigger id="catalog-mode" className="w-full">
                <SelectValue>{(value: CatalogMode) => modeLabels[value]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(modeLabels) as CatalogMode[]).map((option) => (
                  <SelectItem key={option} value={option}>
                    {modeLabels[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="catalog-discount">Rabais par défaut (%)</FieldLabel>
            <Input
              id="catalog-discount"
              inputMode="decimal"
              value={discount}
              disabled={!canManage}
              onChange={(event) => setDiscount(event.target.value)}
            />
            <FieldDescription>Sur votre prix de vente. Un produit qui entre dans la liste prend ce rabais.</FieldDescription>
          </Field>
        </div>

        {mode === "Categories" && (
          <Field>
            <FieldLabel>Catégories</FieldLabel>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {(categories ?? []).map((category) => (
                <label key={category.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={categoryIds.includes(category.id)}
                    disabled={!canManage}
                    onCheckedChange={(checked) =>
                      setCategoryIds((current) =>
                        checked === true ? [...current, category.id] : current.filter((id) => id !== category.id),
                      )
                    }
                  />
                  {category.name}
                  <span className="text-muted-foreground tabular-nums">{category.productCount}</span>
                </label>
              ))}
              {(categories ?? []).length === 0 && (
                <p className="text-sm text-muted-foreground">Aucune catégorie : créez-en dans Inventaire.</p>
              )}
            </div>
          </Field>
        )}

        {discountChanged && catalog.items.length > 0 && (
          <Field>
            <FieldLabel id="catalog-apply-label">
              Appliquer le nouveau rabais ({shownPercent(catalog.defaultDiscountPercent)} % → {discount} %)
            </FieldLabel>
            <div role="radiogroup" aria-labelledby="catalog-apply-label" className="space-y-1.5">
              {(Object.keys(applyLabels) as (ApplyMode | "rien")[]).map((option) => (
                <label key={option} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="catalog-apply"
                    checked={apply === option}
                    onChange={() => setApply(option)}
                    className="size-4 accent-primary"
                  />
                  {applyLabels[option]}
                </label>
              ))}
            </div>
          </Field>
        )}

        {canManage && (
          <div className="flex justify-end">
            <Button onClick={() => void submit()} disabled={save.isPending || !dirty}>
              {save.isPending ? <Spinner /> : <Check />}
              {catalog.exists ? "Enregistrer" : "Créer la liste"}
            </Button>
          </div>
        )}
      </div>

      {catalog.exists && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Chercher dans la liste…" className="min-w-0 flex-1" />
            {canManage && catalog.mode === "Selection" && (
              <div className="w-full sm:w-72">
                <ProductPicker
                  placeholder="Ajouter un produit…"
                  onPick={(product) =>
                    add.mutate(product.id, {
                      onError: (failure) =>
                        toast.error(failure instanceof ApiError ? failure.message : "Impossible d'ajouter ce produit."),
                    })
                  }
                />
              </div>
            )}
          </div>

          {catalog.items.length === 0 ? (
            <EmptyState
              icon={Package}
              title="Aucun produit dans la liste"
              description={
                catalog.mode === "Selection"
                  ? "Ajoutez les produits que ce client peut commander."
                  : "Aucun produit ne correspond à ce choix pour l'instant."
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Produit</TableHead>
                    <TableHead className="hidden md:table-cell">Catégorie</TableHead>
                    <TableHead className="text-right">Prix de vente</TableHead>
                    <TableHead className="w-28 text-right">Rabais (%)</TableHead>
                    <TableHead className="text-right">Prix client</TableHead>
                    {canManage && catalog.mode === "Selection" && <TableHead className="w-10" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.productId}>
                      <TableCell>
                        <span className="font-medium text-foreground">{item.title}</span>
                        {item.code && <span className="block font-mono text-xs text-muted-foreground">{item.code}</span>}
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground md:table-cell">{item.categoryName ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {item.sellingPrice == null ? "—" : formatAmount(item.sellingPrice)}
                      </TableCell>
                      <TableCell className="text-right">
                        <DiscountCell clientId={clientId} item={item} disabled={!canManage} onSaved={onChanged} />
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {item.clientPrice == null ? "Prix sur demande" : formatAmount(item.clientPrice)}
                      </TableCell>
                      {canManage && catalog.mode === "Selection" && (
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Retirer ${item.title}`}
                            disabled={remove.isPending}
                            onClick={() => remove.mutate(item.productId)}
                          >
                            <Trash2 />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/** One product's discount, saved when the field is left. */
function DiscountCell({
  clientId,
  item,
  disabled,
  onSaved,
}: {
  clientId: string;
  item: CatalogItem;
  disabled: boolean;
  onSaved: () => void;
}) {
  const [value, setValue] = useState(shownPercent(item.discountPercent));
  const save = useMutation({
    mutationFn: (discountPercent: number) =>
      api.put(`clients/${clientId}/catalogue/produits/${item.productId}`, { discountPercent }),
  });

  async function commit() {
    const typed = percent(value);
    if (typed === null) {
      setValue(shownPercent(item.discountPercent));
      toast.error("Le rabais s'écrit comme 10 ou 12,5.");
      return;
    }
    if (typed === item.discountPercent) return;
    try {
      await save.mutateAsync(typed);
      onSaved();
    } catch (failure) {
      setValue(shownPercent(item.discountPercent));
      toast.error(failure instanceof ApiError ? failure.message : "Impossible d'enregistrer ce rabais.");
    }
  }

  return (
    <Input
      aria-label={`Rabais sur ${item.title}`}
      inputMode="decimal"
      value={value}
      disabled={disabled || save.isPending}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === "Enter") (event.target as HTMLInputElement).blur();
      }}
      className="ml-auto h-8 w-20 text-right tabular-nums"
    />
  );
}
