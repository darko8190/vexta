"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A rating drawn as five stars, filled to the value (half a star counts). The number is said for
 * a screen reader; the stars are only its picture.
 */
export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={`${value.toLocaleString("fr-CA")} sur 5 étoiles`}>
      {[1, 2, 3, 4, 5].map((step) => {
        const fill = Math.max(0, Math.min(1, value - (step - 1)));
        return (
          <span key={step} className="relative inline-block size-[1em]" aria-hidden="true">
            <Star className="absolute inset-0 size-full text-muted-foreground/40" />
            {fill > 0 && (
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill >= 0.75 ? 100 : fill >= 0.25 ? 50 : 0}%` }}>
                <Star className="size-[1em] fill-amber-400 text-amber-400" />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** The stars and how many reviews they come from, for a card. Nothing with no review yet. */
export function RatingLine({ rating, count, className }: { rating?: number; count?: number; className?: string }) {
  if (!count) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm", className)}>
      <Stars value={rating ?? 0} />
      <span className="tabular-nums text-muted-foreground">
        {(rating ?? 0).toLocaleString("fr-CA", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ({count})
      </span>
    </span>
  );
}

const meaning = ["", "Très mauvais", "Mauvais", "Correct", "Bon", "Excellent"];

/** Choosing one to five stars: a radio group, so arrows and Tab work as they do on any choice. */
export function StarInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;

  return (
    <div className="flex items-center gap-3">
      <div role="radiogroup" aria-label="Note" className="flex" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((step) => (
          <button
            key={step}
            type="button"
            role="radio"
            aria-checked={value === step}
            aria-label={`${step} étoile${step > 1 ? "s" : ""} — ${meaning[step]}`}
            tabIndex={value === step || (value === 0 && step === 1) ? 0 : -1}
            onMouseEnter={() => setHover(step)}
            onClick={() => onChange(step)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowUp") {
                event.preventDefault();
                onChange(Math.min(5, (value || 0) + 1));
              } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
                event.preventDefault();
                onChange(Math.max(1, (value || 2) - 1));
              }
            }}
            className="rounded-sm p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Star className={cn("size-7", step <= shown ? "fill-amber-400 text-amber-400" : "text-muted-foreground/50")} />
          </button>
        ))}
      </div>
      <span className="text-sm text-muted-foreground">{meaning[shown] ?? ""}</span>
    </div>
  );
}
