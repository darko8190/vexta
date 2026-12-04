"use client";

import { useSyncExternalStore } from "react";
import { ImageOff, LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * How the lines of a project or a quote show on a phone: a list of one-line rows, or a grid of
 * cards, one under the other, with the product's photo. Below lg only — from there they are a table. One choice for the device, kept
 * between visits, so the materials and the quotes read the same way.
 */
export type LineView = "liste" | "cartes";

const KEY = "vexta.line-view";
const EVENT = "vexta-line-view";

function read(): LineView {
  try {
    return window.localStorage.getItem(KEY) === "cartes" ? "cartes" : "liste";
  } catch {
    return "liste";
  }
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useLineView(): [LineView, (view: LineView) => void] {
  const view = useSyncExternalStore(subscribe, read, () => "liste" as const);
  function set(next: LineView) {
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Storage blocked: the choice lasts until the page is left.
    }
    window.dispatchEvent(new Event(EVENT));
  }
  return [view, set];
}

/** The two buttons, shown on a phone only. */
export function LineViewToggle({ value, onChange }: { value: LineView; onChange: (view: LineView) => void }) {
  const options = [
    { view: "liste" as const, label: "Liste", icon: List },
    { view: "cartes" as const, label: "Cartes", icon: LayoutGrid },
  ];
  return (
    <div role="radiogroup" aria-label="Affichage des lignes" className="inline-flex rounded-md border border-border p-0.5 lg:hidden">
      {options.map(({ view, label, icon: Icon }) => (
        <button
          key={view}
          type="button"
          role="radio"
          aria-checked={value === view}
          onClick={() => onChange(view)}
          className={cn(
            "flex h-8 items-center gap-1.5 rounded px-2.5 text-xs font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
            value === view ? "bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted/50",
          )}
        >
          <Icon className="size-3.5" />
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * One line as the phone shows it, folded: what it is, how many, what it comes to. A list row or
 * a card depending on the view. Pressing it opens the line; `action` (a delete) sits beside it.
 */
export function LineSummary({
  view,
  title,
  detail,
  amount,
  quantity,
  image,
  badge,
  onOpen,
  openLabel,
  expanded,
  muted,
  flagged,
  action,
}: {
  view: LineView;
  title: string;
  /** Code, quantity and unit, the task: the small line under the title. */
  detail?: string;
  amount?: string;
  /** Quantity and unit, put forward on a card: « 12 un ». */
  quantity?: string;
  /**
   * The product's photograph on a card. `undefined` leaves no room for one (lines that never
   * have a picture); `null` keeps the place with an empty frame so the cards line up.
   */
  image?: string | null;
  badge?: React.ReactNode;
  onOpen?: () => void;
  openLabel?: string;
  /** The line is open below this summary: the summary becomes its header. */
  expanded?: boolean;
  muted?: boolean;
  /** Needs the office's eye: a red border. */
  flagged?: boolean;
  action?: React.ReactNode;
}) {
  const cards = view === "cartes";
  const titleText = (
    <span
      className={cn(
        "block text-sm font-medium",
        cards ? "line-clamp-2" : "truncate",
        muted ? "text-muted-foreground" : "text-foreground",
      )}
    >
      {title || "Sans description"}
    </span>
  );

  // A card: one per row, the photo on the left, and what is read first -- how many, of what
  // unit, for how much -- in large type along the bottom.
  const body = cards ? (
    <>
      {image !== undefined && (
        <span className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed storage URLs, not optimisable
            <img src={image} alt="" loading="lazy" className="size-full object-cover" />
          ) : (
            <ImageOff className="size-5" />
          )}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-1 pr-7">
        {titleText}
        {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
        {badge && <span className="flex flex-wrap gap-1">{badge}</span>}
        {(quantity || amount) && (
          <span className="mt-auto flex items-end justify-between gap-2 pt-1">
            {quantity ? (
              <span className="min-w-0">
                <span className="block text-[11px] text-muted-foreground uppercase">Quantité</span>
                <span className="text-base font-semibold tabular-nums text-foreground">{quantity}</span>
              </span>
            ) : (
              <span />
            )}
            {amount && (
              <span className="shrink-0 text-right">
                <span className="block text-[11px] text-muted-foreground uppercase">Total</span>
                <span className="text-base font-semibold tabular-nums text-foreground">{amount}</span>
              </span>
            )}
          </span>
        )}
      </span>
    </>
  ) : (
    <>
      <span className="min-w-0 flex-1">
        {titleText}
        {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
        {badge && <span className="mt-1 flex flex-wrap gap-1">{badge}</span>}
      </span>
      {amount && <span className="shrink-0 text-sm font-medium tabular-nums text-foreground">{amount}</span>}
    </>
  );
  const inner = cn(
    "flex min-w-0 flex-1 gap-3 rounded-lg p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
    cards ? "items-stretch" : "items-center",
  );
  return (
    <div
      className={cn(
        "relative flex rounded-lg border bg-card lg:hidden",
        !cards && "items-center",
        flagged ? "border-destructive/50" : expanded ? "border-primary/50" : "border-border",
      )}
    >
      {onOpen ? (
        <button type="button" className={inner} aria-expanded={expanded} title={openLabel} onClick={onOpen}>
          {body}
        </button>
      ) : (
        <div className={inner}>{body}</div>
      )}
      {action && <div className={cn("shrink-0", cards ? "absolute top-1 right-1" : "pr-1")}>{action}</div>}
    </div>
  );
}

/** The container of the lines on a phone: one line under the other, rows or cards. */
export function lineContainerClass(view: LineView): string {
  return view === "cartes" ? "space-y-3 lg:hidden" : "space-y-2 lg:hidden";
}
