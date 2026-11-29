"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TermsText } from "@/components/terms/terms-text";

/**
 * The box a company ticks to accept the terms when it is created. The terms open in a window
 * over the page, so the form being filled is never left nor lost.
 */
export function TermsCheckbox({
  id,
  checked,
  onCheckedChange,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex items-start gap-2 text-sm">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onCheckedChange(value === true)} className="mt-0.5" />
      <label htmlFor={id} className="text-muted-foreground">
        J&apos;ai lu et j&apos;accepte, au nom de l&apos;entreprise, les{" "}
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
          className="font-medium text-foreground underline underline-offset-4"
        >
          conditions d&apos;utilisation
        </button>
        , notamment que l&apos;entreprise est seule responsable de ses prix, de ses taxes et de ses documents.
      </label>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Conditions d&apos;utilisation</DialogTitle>
          </DialogHeader>
          <div className="-mx-4 max-h-[60dvh] overflow-y-auto px-4">
            <TermsText />
          </div>
          <DialogFooter>
            <Button
              type="button"
              onClick={() => {
                onCheckedChange(true);
                setOpen(false);
              }}
            >
              J&apos;accepte
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Fermer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
