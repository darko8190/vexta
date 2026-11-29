"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { toast } from "sonner";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { parseDecimal, quantity } from "@/components/products/product-format";
import { cn } from "@/lib/utils";
import { RequiredMark } from "@/components/ui/required-mark";
import { useAddProductStock } from "@/hooks/use-products";
import { ApiError } from "@/lib/api";
import { ex } from "@/lib/placeholders";

const formSchema = z.object({
  quantityChange: z.string().trim().min(1, "Indiquez une quantité."),
  reason: z.string().trim().max(200, "200 caractères maximum."),
});

type FormValues = z.infer<typeof formSchema>;

/**
 * A movement of stock: a delivery, a count, a correction.
 *
 * It asks for the change rather than the new total, because that is what the person has in front
 * of them — six boxes arrived, two were broken — and it is what the history has to record for
 * the figure on the shelf to be explainable afterwards.
 */
type MovementKind = "ajout" | "diminution" | "ajustement";

const kindLabels: Record<MovementKind, string> = {
  ajout: "Ajout",
  diminution: "Diminution",
  ajustement: "Ajustement",
};

const kindHelp: Record<MovementKind, string> = {
  ajout: "Ce qui entre en stock : 6, 2,5.",
  diminution: "Ce qui sort du stock : 2, 0,5.",
  ajustement: "Ce que vous avez compté sur la tablette ; l'écart est enregistré.",
};

/** What the history shows when no reason is typed. */
const kindReason: Record<MovementKind, string> = {
  ajout: "Ajout",
  diminution: "Diminution",
  ajustement: "Ajustement après décompte",
};

export function StockMovementDialog({
  open,
  onOpenChange,
  productId,
  productTitle,
  quantityOnHand,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: string;
  productTitle: string;
  quantityOnHand: number;
}) {
  const addStock = useAddProductStock(productId);
  // Ajout and Diminution move the stock by the quantity; Ajustement sets it to what was counted.
  const [kind, setKind] = useState<MovementKind>("ajout");

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { quantityChange: "", reason: "" },
  });

  useEffect(() => {
    if (!open) return;
    form.reset({ quantityChange: "", reason: "" });
  }, [open, form]);

  function pickKind(next: MovementKind) {
    setKind(next);
    form.clearErrors("quantityChange");
  }

  async function onSubmit(values: FormValues) {
    const typed = parseDecimal(values.quantityChange, { places: 3 });

    if (typed === "invalid" || typed === null || typed < 0) {
      toast.error("Une quantité s'écrit comme 6 ou 2,5.");
      return;
    }

    const change =
      kind === "ajout" ? typed : kind === "diminution" ? -typed : Math.round((typed - quantityOnHand) * 1000) / 1000;

    if (change === 0) {
      toast.error(kind === "ajustement" ? "C'est déjà la quantité en main." : "Indiquez une quantité autre que zéro.");
      return;
    }

    try {
      await addStock.mutateAsync({
        quantityChange: change,
        reason: values.reason || kindReason[kind],
      });
      toast.success("Inventaire ajusté.");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'ajuster l'inventaire.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ajuster l&apos;inventaire</DialogTitle>
          <DialogDescription>
            {`« ${productTitle} » : ${quantity(quantityOnHand)} en main en ce moment.`}
          </DialogDescription>
        </DialogHeader>

        <form
          id="stock-movement-form"
          onSubmit={(event) => {
            event.stopPropagation();
            return form.handleSubmit(onSubmit)(event);
          }}
          noValidate
        >
          <FieldGroup>
            <Field>
              <FieldLabel id="stock-kind-label">Type</FieldLabel>
              <div role="radiogroup" aria-labelledby="stock-kind-label" className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted/40 p-1">
                {(Object.keys(kindLabels) as MovementKind[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={kind === option}
                    onClick={() => pickKind(option)}
                    className={cn(
                      "h-8 rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      kind === option ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {kindLabels[option]}
                  </button>
                ))}
              </div>
            </Field>

            <Controller
              name="quantityChange"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="stock-change">
                    {kind === "ajustement" ? "Quantité comptée" : "Quantité"} <RequiredMark />
                  </FieldLabel>
                  <Input
                    {...field}
                    id="stock-change"
                    inputMode="decimal"
                    placeholder={ex("6")}
                    aria-invalid={fieldState.invalid}
                    aria-required="true"
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    <FieldDescription>{kindHelp[kind]}</FieldDescription>
                  )}
                </Field>
              )}
            />

            <Controller
              name="reason"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="stock-reason">Raison</FieldLabel>
                  <Input
                    {...field}
                    id="stock-reason"
                    placeholder={ex("Réception Patrick Morin")}
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid ? (
                    <FieldError errors={[fieldState.error]} />
                  ) : (
                    <FieldDescription>Dans vos mots. C&apos;est ce que l&apos;historique affichera.</FieldDescription>
                  )}
                </Field>
              )}
            />
          </FieldGroup>
        </form>

        <DialogFooter>
          <Button type="submit" form="stock-movement-form" disabled={addStock.isPending}>
            {addStock.isPending && <Spinner />}
            Enregistrer le mouvement
          </Button>
          <DialogClose render={<Button type="button" variant="outline" />}>Annuler</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
