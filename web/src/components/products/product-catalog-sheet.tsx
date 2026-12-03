"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ImageOff, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchInput } from "@/components/layout/search-input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useProductCategoriesQuery } from "@/hooks/use-products";
import { api, buildQuery } from "@/lib/api";
import type { PagedResult, ProductRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE = 24;

const priceFormat = new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD" });

function quantityLabel(quantity: number): string {
  return quantity.toLocaleString("fr-CA", { maximumFractionDigits: 2 });
}

/**
 * Picking products the way a counter catalogue works: the categories down the left, a search
 * bar across the top, the products as cards with their photo, and on each card a quantity and
 * a + that adds it. Every add is confirmed on screen, and the card keeps count of what was
 * added, so nobody has to scroll back to check the line went in.
 *
 * Built for the telephone first — the place the crew adds what it used — and used the same way
 * on a desk.
 */
export function ProductCatalogSheet({
  open,
  onOpenChange,
  onAdd,
  hidePrices = false,
  title = "Ajouter des produits",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** One product, the quantity chosen on its card. May save; the sheet waits for it. */
  onAdd: (product: ProductRecord, quantity: number) => void | Promise<void>;
  /** The crew's view: what it is and how many, never what it is worth. */
  hidePrices?: boolean;
  title?: string;
}) {
  const [typed, setTyped] = useState("");
  const search = useDebouncedValue(typed.trim(), 250);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [pages, setPages] = useState(1);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [added, setAdded] = useState<Record<string, number>>({});
  const [adding, setAdding] = useState<string | null>(null);

  const { data: categories } = useProductCategoriesQuery();
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["products", "catalogue", search, categoryId ?? "", pages],
    queryFn: () =>
      api.get<PagedResult<ProductRecord>>(
        `products${buildQuery({ page: 1, pageSize: Math.min(PAGE * pages, 100), search, categoryId })}`,
      ),
    enabled: open,
    placeholderData: (previous) => previous,
  });

  const products = data?.items ?? [];
  const more = (data?.totalCount ?? 0) > products.length && PAGE * pages < 100;
  const shownCategories = (categories ?? []).filter((category) => category.productCount > 0);

  function quantityOf(id: string) {
    return quantities[id] ?? 1;
  }

  function setQuantity(id: string, quantity: number) {
    setQuantities((previous) => ({ ...previous, [id]: Math.max(0, Math.round(quantity * 100) / 100) }));
  }

  async function add(product: ProductRecord) {
    const quantity = quantityOf(product.id);
    if (!(quantity > 0)) {
      toast.error("Entrez une quantité plus grande que zéro.");
      return;
    }
    setAdding(product.id);
    try {
      await onAdd(product, quantity);
      setAdded((previous) => ({ ...previous, [product.id]: (previous[product.id] ?? 0) + quantity }));
      setQuantity(product.id, 1);
      toast.success(`${product.title} ajouté`, {
        description: `Quantité : ${quantityLabel(quantity)}${product.unit ? ` ${product.unit}` : ""}`,
      });
    } catch {
      // The caller said why; the card keeps its quantity for another try.
    } finally {
      setAdding(null);
    }
  }

  const addedCount = Object.keys(added).length;

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setAdded({});
          setQuantities({});
          setTyped("");
          setCategoryId(null);
          setPages(1);
        }
        onOpenChange(next);
      }}
    >
      <SheetContent wide>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>Choisissez la quantité sur la carte, puis le +. Ajoutez-en autant qu&apos;il faut.</SheetDescription>
        </SheetHeader>

        <div className="px-4 pb-3">
          <SearchInput
            value={typed}
            onChange={(value) => {
              setTyped(value);
              setPages(1);
            }}
            placeholder="Rechercher un produit, un code…"
          />
        </div>

        <div className="flex min-h-0 flex-1 gap-3 px-4">
          {/* The categories, down the left even on a phone: a thumb moves between them without
              losing the cards. */}
          <nav aria-label="Catégories" className="w-24 shrink-0 space-y-1 overflow-y-auto pb-4 sm:w-44">
            <CategoryButton active={categoryId === null} onClick={() => { setCategoryId(null); setPages(1); }}>
              Tous
            </CategoryButton>
            {shownCategories.map((category) => (
              <CategoryButton
                key={category.id}
                active={categoryId === category.id}
                onClick={() => {
                  setCategoryId(category.id);
                  setPages(1);
                }}
              >
                {category.name}
              </CategoryButton>
            ))}
          </nav>

          <div className="min-w-0 flex-1 overflow-y-auto pb-4">
            {isLoading ? (
              <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                {Array.from({ length: 6 }).map((_, index) => (
                  <Skeleton key={index} className="h-56 w-full" />
                ))}
              </div>
            ) : products.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                {search ? "Aucun produit ne correspond à la recherche." : "Aucun produit dans cette catégorie."}
              </p>
            ) : (
              <>
                <div
                  className={cn(
                    "grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4",
                    isFetching && "opacity-70",
                  )}
                >
                  {products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      hidePrices={hidePrices}
                      quantity={quantityOf(product.id)}
                      onQuantity={(quantity) => setQuantity(product.id, quantity)}
                      added={added[product.id]}
                      adding={adding === product.id}
                      onAdd={() => void add(product)}
                    />
                  ))}
                </div>
                {more && (
                  <div className="mt-3 flex justify-center">
                    <Button variant="outline" size="sm" onClick={() => setPages((value) => value + 1)} disabled={isFetching}>
                      Voir plus de produits
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <SheetFooter>
          <Button onClick={() => onOpenChange(false)}>
            <Check />
            {addedCount > 0 ? `Terminé · ${addedCount} produit${addedCount > 1 ? "s" : ""} ajouté${addedCount > 1 ? "s" : ""}` : "Terminé"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function CategoryButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "w-full rounded-md px-2 py-2 text-left text-xs leading-tight break-words transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm",
        active ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted/50",
      )}
    >
      {children}
    </button>
  );
}

function ProductCard({
  product,
  hidePrices,
  quantity,
  onQuantity,
  added,
  adding,
  onAdd,
}: {
  product: ProductRecord;
  hidePrices: boolean;
  quantity: number;
  onQuantity: (quantity: number) => void;
  added: number | undefined;
  adding: boolean;
  onAdd: () => void;
}) {
  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border bg-card",
        added ? "border-primary/60" : "border-border",
      )}
    >
      <div className="relative aspect-[4/3] w-full bg-muted">
        {product.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed storage URLs, not optimisable
          <img src={product.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageOff className="size-6" />
          </div>
        )}
        {added ? (
          <span className="absolute top-1.5 right-1.5 flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
            <Check className="size-3" />
            {quantityLabel(added)}
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-1 p-2">
        <p className="line-clamp-2 text-sm font-medium text-foreground">{product.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {[product.code, product.unit].filter(Boolean).join(" · ") || " "}
        </p>
        {!hidePrices && product.sellingPrice != null && (
          <p className="text-sm tabular-nums text-foreground">{priceFormat.format(product.sellingPrice)}</p>
        )}

        <div className="mt-auto flex items-center gap-1 pt-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Une de moins : ${product.title}`}
            onClick={() => onQuantity(Math.max(0, quantity - 1))}
          >
            <Minus />
          </Button>
          <Input
            aria-label={`Quantité de ${product.title}`}
            inputMode="decimal"
            className="h-8 min-w-0 flex-1 px-1 text-center"
            value={String(quantity)}
            onChange={(event) => {
              const parsed = Number(event.target.value.replace(",", "."));
              onQuantity(Number.isFinite(parsed) ? parsed : 0);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Une de plus : ${product.title}`}
            onClick={() => onQuantity(quantity + 1)}
          >
            <Plus />
          </Button>
        </div>
        <Button type="button" className="w-full" onClick={onAdd} disabled={adding || !(quantity > 0)}>
          <Plus />
          Ajouter
        </Button>
      </div>
    </div>
  );
}
