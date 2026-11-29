"use client";

import { Checkbox } from "@/components/ui/checkbox";

/**
 * The box a company ticks to accept the terms when it is created. The terms open in a new tab,
 * so the form being filled is not lost.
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
  return (
    <div className="flex items-start gap-2 text-sm">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onCheckedChange(value === true)} className="mt-0.5" />
      <label htmlFor={id} className="text-muted-foreground">
        J&apos;ai lu et j&apos;accepte, au nom de l&apos;entreprise, les{" "}
        <a
          href="/conditions-utilisation"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-foreground underline underline-offset-4"
        >
          conditions d&apos;utilisation
        </a>
        , notamment que l&apos;entreprise est seule responsable de ses prix, de ses taxes et de ses documents.
      </label>
    </div>
  );
}
