"use client";

import { useState } from "react";
import { Barcode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { code128Svg } from "@/lib/barcode";

/**
 * The barcode as it is printed on the box, with the characters under it the way every shelf
 * label has them — a scanner reads the bars, a person reads the line.
 *
 * A value Code 128 cannot carry (an accent, a dash someone pasted) shows as plain text instead
 * of nothing: the code is still the code, and a symbol no scanner would accept is worse than
 * none. The markup is generated from module widths alone, so there is nothing in it to escape.
 */
export function ProductBarcode({ value, className }: { value: string; className?: string }) {
  const svg = code128Svg(value);

  if (svg === null) {
    return <span className="font-mono text-sm text-muted-foreground">{value}</span>;
  }

  return (
    <div className={className}>
      <div
        className="h-12 w-full max-w-64 text-foreground"
        role="img"
        aria-label={`Code à barres ${value}`}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="mt-1 max-w-64 text-center font-mono text-xs tracking-[0.25em] text-muted-foreground">
        {value}
      </div>
    </div>
  );
}

/**
 * Opens the barcode large, to check it reads or to scan it off the screen. Disabled while there
 * is no code to show.
 */
export function BarcodeViewButton({
  value,
  label = false,
}: {
  value: string | null | undefined;
  /** With its words (« Code à barres »), or an icon alone beside a field. */
  label?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const code = value?.trim() ?? "";

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={label ? "default" : "icon"}
        disabled={!code}
        aria-label="Voir le code à barres"
        title="Voir le code à barres"
        onClick={() => setOpen(true)}
      >
        <Barcode />
        {label && "Code à barres"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Code à barres</DialogTitle>
          </DialogHeader>
          <div className="flex justify-center rounded-lg bg-white p-6 text-black">
            {code && <ProductBarcode value={code} className="w-full [&>div]:mx-auto [&>div]:max-w-80 [&>div:first-child]:h-24 [&>div:first-child]:text-black" />}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
