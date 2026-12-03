"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck } from "lucide-react";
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError } from "@/lib/api";
import { todayIso } from "@/lib/dates";

/**
 * « Marquer envoyée le » : for an invoice or a quote that left by another road — handed over,
 * mailed, sent from somebody's own mailbox. Nothing is emailed; the date given becomes the
 * « Envoyée le », and a draft becomes sent.
 */
export function MarkSentButton({
  kind,
  id,
  label,
}: {
  kind: "facture" | "soumission";
  id: string;
  /** The document's number, for the title of the window. */
  label: string;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(todayIso);
  const feminine = kind === "facture";

  const markSent = useMutation({
    mutationFn: () =>
      api.post(kind === "facture" ? `invoices/${id}/marquer-envoyee` : `soumissions/${id}/marquer-envoyee`, { date }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [kind === "facture" ? "invoices" : "quotes"] });
      void queryClient.invalidateQueries({ queryKey: ["envois", kind, id] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });

  const valid = Boolean(date) && date <= todayIso();

  async function submit() {
    try {
      await markSent.mutateAsync();
      toast.success(feminine ? "Facture marquée envoyée." : "Soumission marquée envoyée.");
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de la marquer envoyée.");
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setDate(todayIso());
          setOpen(true);
        }}
      >
        <CalendarCheck />
        Marquer envoyée le…
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Marquer {feminine ? "la facture" : "la soumission"} {label} envoyée
            </DialogTitle>
            <DialogDescription>
              Pour {feminine ? "une facture remise" : "une soumission remise"} en main propre, postée ou envoyée de
              votre propre courriel. Rien n&apos;est envoyé au client.
            </DialogDescription>
          </DialogHeader>
          <div className="px-4">
            <Field>
              <FieldLabel htmlFor={`mark-sent-${id}`}>
                Envoyée le
                <RequiredMark />
              </FieldLabel>
              <Input
                id={`mark-sent-${id}`}
                type="date"
                max={todayIso()}
                value={date}
                aria-invalid={!valid}
                onChange={(event) => setDate(event.target.value)}
              />
              {!valid && <FieldDescription>Choisissez une date passée ou aujourd&apos;hui.</FieldDescription>}
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => void submit()} disabled={!valid || markSent.isPending}>
              {markSent.isPending && <Spinner />}
              Marquer envoyée
            </Button>
            <DialogClose render={<Button type="button" variant="outline" />}>Annuler</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
