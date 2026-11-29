"use client";

import { useState } from "react";
import { CheckCircle2, ImageIcon, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { SignInToOrder } from "@/components/public/public-account-bar";
import { useBasket } from "@/hooks/use-basket";
import { useOrderEligibilityQuery, usePlaceOrder } from "@/hooks/use-orders";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api";
import { ex } from "@/lib/placeholders";
import { orderFulfillmentLabels, type OrderFulfillment, type PublicProduct } from "@/lib/types";

const money = new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD" });

/** Sent with a product id to open that product's window on the page (see ProductCatalog). */
export const OPEN_PRODUCT_EVENT = "vexta:ouvrir-produit";

interface DeliveryAddress {
  name: string;
  line1: string;
  line2: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
  instructions: string;
}

const BLANK_ADDRESS: DeliveryAddress = {
  name: "",
  line1: "",
  line2: "",
  city: "",
  province: "QC",
  postalCode: "",
  country: "Canada",
  instructions: "",
};

/** The address as one block of text, the way a delivery slip and the order read it. */
function addressText(address: DeliveryAddress) {
  return [
    address.name.trim(),
    [address.line1.trim(), address.line2.trim()].filter(Boolean).join(", "),
    [address.city.trim(), address.province.trim()].filter(Boolean).join(" (") + (address.province.trim() && address.city.trim() ? ")" : ""),
    [address.postalCode.trim().toUpperCase(), address.country.trim()].filter(Boolean).join(", "),
    address.instructions.trim() ? `Instructions : ${address.instructions.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** What is still missing for the address to be delivered to, or null. */
function addressProblem(address: DeliveryAddress, shipping: boolean) {
  if (!address.line1.trim()) return "Indiquez l'adresse (numéro et rue).";
  if (!address.city.trim()) return "Indiquez la ville.";
  if (!address.postalCode.trim()) return "Indiquez le code postal.";
  if (shipping && !address.province.trim()) return "Indiquez la province.";
  if (shipping && !address.country.trim()) return "Indiquez le pays.";
  return null;
}

const STEPS = ["Vérification de l'inventaire", "Calcul des prix", "Création de la commande"];

/**
 * The button that puts a product in the basket.
 *
 * Its own small component so the product card stays a card: everything about what a basket is
 * lives in the hook, and the card only has to know which product it is showing.
 */
export function AddToBasketButton({
  slug,
  product,
}: {
  slug: string;
  product: { id: string; title: string; unit: string | null; sellingPrice: number | null };
}) {
  const basket = useBasket(slug);
  // How many go in with the next press. Typed or stepped, and back to one once they are in.
  const [quantity, setQuantity] = useState(1);

  // A product with no price is "prix sur demande" on the page, and the API refuses it on an
  // order: the customer would be agreeing to a figure nobody has named. No button, rather than
  // a button that is refused after they have filled in a delivery note.
  if (product.sellingPrice === null) return null;

  const inBasket = basket.items.find((line) => line.productId === product.id);
  const valid = Number.isInteger(quantity) && quantity >= 1 && quantity <= 10_000;

  return (
    <div className="mt-3 flex items-center gap-1.5">
      <div className="flex shrink-0 items-center rounded-lg border border-input">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Un de moins"
          disabled={quantity <= 1}
          onClick={() => setQuantity((value) => Math.max(1, value - 1))}
        >
          <Minus className="size-3.5" />
        </Button>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={10000}
          value={Number.isNaN(quantity) ? "" : quantity}
          onChange={(event) => setQuantity(Math.floor(Number(event.target.value)))}
          aria-label={`Quantité de ${product.title}`}
          className="w-10 [appearance:textfield] bg-transparent text-center text-sm tabular-nums outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Un de plus"
          onClick={() => setQuantity((value) => (Number.isNaN(value) ? 1 : value + 1))}
        >
          <Plus className="size-3.5" />
        </Button>
      </div>
      <Button
        type="button"
        variant={inBasket ? "secondary" : "outline"}
        size="sm"
        className="min-w-0 flex-1"
        disabled={!valid}
        onClick={() => {
          basket.add(
            {
              productId: product.id,
              title: product.title,
              unit: product.unit,
              unitPrice: product.sellingPrice ?? 0,
            },
            quantity,
          );
          setQuantity(1);
        }}
      >
        <ShoppingBag className="size-4" />
        <span className="truncate">{inBasket ? `Ajouter (${inBasket.quantity} au panier)` : "Ajouter"}</span>
      </Button>
    </div>
  );
}

/**
 * The basket, and the order that comes out of it.
 *
 * A button in the bar that stays at the top right of the window while the visitor scrolls,
 * where every shop keeps it: somebody adding a fourth item is halfway down a catalogue, and a
 * basket they have to scroll back to find is a basket they forget they have.
 *
 * Ordering needs an account — the dialog says so plainly to a visitor who has none, and offers
 * the same sign-in as applying for a job rather than a second one of its own.
 */
const ALL_WAYS: OrderFulfillment[] = ["Ramassage", "Livraison", "Expedition"];

/** Whether a product (or the parent of a variant) lets an order go out that way. */
function productAllows(product: PublicProduct | undefined, way: OrderFulfillment) {
  if (!product) return true;
  const flag =
    way === "Ramassage" ? product.allowsPickup : way === "Livraison" ? product.allowsLocalDelivery : product.allowsShipping;
  return flag !== false;
}

export function BasketPanel({
  slug,
  companyName,
  fulfillments,
  products,
}: {
  slug: string;
  companyName: string;
  /** How the company sends its orders out. */
  fulfillments?: OrderFulfillment[] | null;
  /** The shop window, to know what each product in the basket allows. */
  products?: PublicProduct[];
}) {
  const { user } = useAuth();
  const basket = useBasket(slug);
  const place = usePlaceOrder();

  // What every product in the basket allows, among what the company offers.
  const owner = (productId: string) =>
    (products ?? []).find((product) => product.id === productId || product.variants.some((variant) => variant.id === productId));
  const ways = (fulfillments && fulfillments.length > 0 ? fulfillments : ["Ramassage" as const]).filter((way) =>
    basket.items.every((item) => productAllows(owner(item.productId), way)),
  );
  const [pickedWay, setPickedWay] = useState<OrderFulfillment | null>(null);
  const way = pickedWay && ways.includes(pickedWay) ? pickedWay : (ways[0] ?? null);
  const [addressDraft, setAddress] = useState<DeliveryAddress | null>(null);
  const [step, setStep] = useState(0);

  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Asked only once the dialog is open and there is somebody to ask about. A visitor reading
  // the page has not yet asked a question that needs answering.
  const eligibility = useOrderEligibilityQuery(slug, open && Boolean(user));

  // What the company has on file, unless this person has typed something else for this order.
  const phoneValue = phoneTouched ? phone : phone || (eligibility.data?.contactPhone ?? "");

  // The account's address until this person types another one for this order.
  const saved = eligibility.data?.defaultAddress;
  const address: DeliveryAddress = addressDraft ?? {
    ...BLANK_ADDRESS,
    name: eligibility.data?.contactName ?? "",
    line1: saved?.line1 ?? "",
    line2: saved?.line2 ?? "",
    city: saved?.city ?? "",
    province: saved?.province ?? BLANK_ADDRESS.province,
    postalCode: saved?.postalCode ?? "",
    country: saved?.country ?? BLANK_ADDRESS.country,
  };
  function changeAddress(patch: Partial<DeliveryAddress>) {
    setAddress({ ...address, ...patch });
  }

  /** The product behind a basket line (a variant's parent), for its picture and its window. */
  function imageOf(productId: string) {
    const product = owner(productId);
    return product?.imageUrl ?? product?.images[0]?.url ?? null;
  }
  function openProduct(productId: string) {
    setOpen(false);
    window.dispatchEvent(new CustomEvent(OPEN_PRODUCT_EVENT, { detail: productId }));
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) return;

    setError(null);
    setDone(null);
  }

  async function send() {
    setError(null);
    if (!way) {
      setError("Ces articles ne peuvent pas partir de la même façon. Passez-les en deux commandes.");
      return;
    }
    if (way !== "Ramassage") {
      const problem = addressProblem(address, way === "Expedition");
      if (problem) {
        setError(problem);
        return;
      }
    }

    // The steps move on while the API works: the stock is checked first, there.
    setStep(0);
    const timers = [setTimeout(() => setStep(1), 700), setTimeout(() => setStep(2), 1400)];
    try {
      const result = await place.mutateAsync({
        slug,
        lines: basket.items.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
        })),
        note: note.trim() || null,
        contactPhone: phoneValue.trim() || null,
        fulfillment: way,
        deliveryAddress: way && way !== "Ramassage" ? addressText(address) : null,
      });

      // Emptied only once the API has the order. A network failure that cleared the basket
      // would cost somebody the twenty minutes they spent filling it.
      basket.clear();
      setNote("");

      if (result.paymentUrl) {
        // Straight to the till. Not a link to press: somebody who has just agreed to pay has
        // made the decision, and a second button between them and the card form is a place to
        // change their mind about something they already decided.
        window.location.href = result.paymentUrl;
        return;
      }

      setDone(result.message);
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Votre commande n'a pas pu être envoyée.",
      );
    } finally {
      timers.forEach(clearTimeout);
    }
  }

  const ready = Boolean(user) && eligibility.data?.canOrder === true;

  // Said before the button rather than discovered after it: "Commander" and "Payer et
  // commander" are two different promises, and somebody about to be sent to a card form has a
  // right to know that before they press.
  const requiresPayment = eligibility.data?.requiresPayment === true;

  return (
    <>
      <Button
        type="button"
        variant={basket.count > 0 ? "default" : "outline"}
        size="sm"
        onClick={() => onOpenChange(true)}
        aria-label={`Mon panier, ${basket.count} article${basket.count > 1 ? "s" : ""}`}
      >
        <ShoppingBag className="size-4" aria-hidden="true" />
        <span className="tabular-nums">{basket.count}</span>
        {basket.count > 0 && (
          <span className="hidden tabular-nums sm:inline">· {money.format(basket.subtotal)}</span>
        )}
      </Button>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Mon panier — {companyName}</DialogTitle>
            <DialogDescription>
              {!user
                ? "Il faut un compte Vexta pour commander."
                : requiresPayment
                  ? "Vous payez par carte maintenant. La livraison se règle avec l'entreprise."
                  : "L'entreprise vous confirmera le prix final et la livraison."}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[60vh] overflow-y-auto px-4">
            {place.isPending ? (
              <div className="space-y-3 py-6" role="status" aria-live="polite">
                <p className="text-sm font-medium text-foreground">Traitement de votre commande…</p>
                <ol className="space-y-2">
                  {STEPS.map((label, index) => (
                    <li key={label} className="flex items-center gap-2 text-sm">
                      {index < step ? (
                        <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                      ) : index === step ? (
                        <Spinner className="size-4" />
                      ) : (
                        <span className="size-4 rounded-full border border-border" aria-hidden="true" />
                      )}
                      <span className={index <= step ? "text-foreground" : "text-muted-foreground"}>{label}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : done ? (
              <Alert>
                <CheckCircle2 />
                <AlertDescription>{done}</AlertDescription>
              </Alert>
            ) : !user ? (
              <SignInToOrder slug={slug} />
            ) : basket.items.length === 0 && !done ? (
              <p className="py-4 text-sm text-muted-foreground">
                Votre panier est vide. Ajoutez un produit pour commander.
              </p>
            ) : eligibility.isLoading ? (
              <p className="py-4 text-sm text-muted-foreground">Un instant…</p>
            ) : eligibility.data?.canOrder === false ? (
              <Alert variant="destructive">
                <AlertDescription>
                  {eligibility.data.refusal ??
                    "Cette entreprise ne prend pas de commandes en ligne pour le moment."}
                </AlertDescription>
              </Alert>
            ) : (
              <FieldGroup>
                {error && (
                  <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                <ul className="divide-y divide-border">
                  {basket.items.map((line) => (
                    <li key={line.productId} className="flex items-center gap-3 py-3">
                      <button
                        type="button"
                        onClick={() => openProduct(line.productId)}
                        className="size-12 shrink-0 overflow-hidden rounded-md border border-border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Voir la fiche de ${line.title}`}
                      >
                        {imageOf(line.productId) ? (
                          // eslint-disable-next-line @next/next/no-img-element -- a signed link from storage
                          <img src={imageOf(line.productId)!} alt="" className="size-full object-cover" />
                        ) : (
                          <ImageIcon className="m-auto size-5 text-muted-foreground" aria-hidden="true" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openProduct(line.productId)}
                          className="block max-w-full truncate text-left text-sm font-medium text-foreground hover:underline"
                        >
                          {line.title}
                        </button>
                        <p className="text-xs text-muted-foreground">
                          {money.format(line.unitPrice)}
                          {line.unit ? ` / ${line.unit}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Retirer un ${line.title}`}
                          onClick={() => basket.setQuantity(line.productId, line.quantity - 1)}
                        >
                          <Minus className="size-4" />
                        </Button>
                        <span className="w-8 text-center text-sm tabular-nums">{line.quantity}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Ajouter un ${line.title}`}
                          onClick={() => basket.setQuantity(line.productId, line.quantity + 1)}
                        >
                          <Plus className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Retirer ${line.title} du panier`}
                          onClick={() => basket.remove(line.productId)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>

                      <p className="w-20 text-right text-sm font-medium tabular-nums text-foreground">
                        {money.format(line.quantity * line.unitPrice)}
                      </p>
                    </li>
                  ))}
                </ul>

                <p className="text-right text-sm text-foreground">
                  Sous-total : <strong className="tabular-nums">{money.format(basket.subtotal)}</strong>
                  <span className="block text-xs text-muted-foreground">
                    {requiresPayment
                      ? "Les taxes s'ajoutent au paiement. La livraison se règle avec l'entreprise."
                      : "Les taxes et la livraison s'ajoutent sur la facture."}
                  </span>
                </p>

                <Field>
                  <FieldLabel>Comment recevoir votre commande</FieldLabel>
                  {ways.length === 0 ? (
                    <FieldDescription>
                      Ces articles ne peuvent pas partir de la même façon. Passez-les en deux commandes.
                    </FieldDescription>
                  ) : (
                    <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
                      {ALL_WAYS.filter((item) => ways.includes(item)).map((item) => (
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
                  )}
                </Field>

                {way && way !== "Ramassage" && (
                  <fieldset className="space-y-3 rounded-lg border border-border p-3">
                    <legend className="px-1 text-sm font-medium text-foreground">
                      {way === "Expedition" ? "Adresse d'expédition" : "Adresse de livraison"}
                    </legend>
                    {saved && !addressDraft && (
                      <p className="text-xs text-muted-foreground">Prise de votre compte. Modifiez-la au besoin.</p>
                    )}
                    <Field>
                      <FieldLabel htmlFor="order-recipient">Destinataire</FieldLabel>
                      <Input
                        id="order-recipient"
                        autoComplete="name"
                        value={address.name}
                        onChange={(event) => changeAddress({ name: event.target.value })}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="order-line1">Adresse</FieldLabel>
                      <Input
                        id="order-line1"
                        autoComplete="address-line1"
                        value={address.line1}
                        onChange={(event) => changeAddress({ line1: event.target.value })}
                        placeholder={ex("123, rue Principale")}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="order-line2">App., bureau, unité</FieldLabel>
                      <Input
                        id="order-line2"
                        autoComplete="address-line2"
                        value={address.line2}
                        onChange={(event) => changeAddress({ line2: event.target.value })}
                      />
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field>
                        <FieldLabel htmlFor="order-city">Ville</FieldLabel>
                        <Input
                          id="order-city"
                          autoComplete="address-level2"
                          value={address.city}
                          onChange={(event) => changeAddress({ city: event.target.value })}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="order-province">Province</FieldLabel>
                        <Input
                          id="order-province"
                          autoComplete="address-level1"
                          value={address.province}
                          onChange={(event) => changeAddress({ province: event.target.value })}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="order-postal">Code postal</FieldLabel>
                        <Input
                          id="order-postal"
                          autoComplete="postal-code"
                          value={address.postalCode}
                          onChange={(event) => changeAddress({ postalCode: event.target.value })}
                          placeholder={ex("G1A 1A1")}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="order-country">Pays</FieldLabel>
                        <Input
                          id="order-country"
                          autoComplete="country-name"
                          value={address.country}
                          onChange={(event) => changeAddress({ country: event.target.value })}
                        />
                      </Field>
                    </div>
                    <Field>
                      <FieldLabel htmlFor="order-instructions">
                        {way === "Expedition" ? "Instructions pour le transporteur" : "Instructions de livraison"}
                      </FieldLabel>
                      <Textarea
                        id="order-instructions"
                        rows={2}
                        value={address.instructions}
                        onChange={(event) => changeAddress({ instructions: event.target.value })}
                        placeholder={ex("Laisser à la porte arrière. Code de la barrière : 1234.")}
                      />
                    </Field>
                  </fieldset>
                )}

                <Field>
                  <FieldLabel htmlFor="order-phone">Téléphone</FieldLabel>
                  <Input
                    id="order-phone"
                    value={phoneValue}
                    onChange={(event) => {
                      setPhoneTouched(true);
                      setPhone(event.target.value);
                    }}
                    placeholder={ex("418 555-0199")}
                  />
                  <FieldDescription>
                    Le numéro où vous joindre pour cette commande.
                  </FieldDescription>
                </Field>

                <Field>
                  <FieldLabel htmlFor="order-note">Un mot à l&apos;entreprise</FieldLabel>
                  <Textarea
                    id="order-note"
                    rows={3}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder={ex("Livraison au chantier, rue Saint-Jean. Avant vendredi si possible.")}
                  />
                  <FieldDescription>
                    Optionnel. Une date, une question.
                  </FieldDescription>
                </Field>
              </FieldGroup>
            )}
          </div>

          <DialogFooter>
            {place.isPending ? null : ready && !done && basket.items.length > 0 ? (
              <>
                <Button type="button" onClick={() => void send()} disabled={place.isPending}>
                  {place.isPending && <Spinner />}
                  {requiresPayment ? "Payer et commander" : "Envoyer ma commande"}
                </Button>
                <DialogClose render={<Button type="button" variant="outline" />}>
                  Continuer mes achats
                </DialogClose>
              </>
            ) : (
              <DialogClose render={<Button type="button" variant="outline" />}>Fermer</DialogClose>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
