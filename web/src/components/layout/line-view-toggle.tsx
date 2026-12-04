"use client";

import { useSyncExternalStore } from "react";
import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * How the lines of a project or a quote show on a phone: a list of one-line rows, or a grid of
 * small cards. Below lg only — from there they are a table. One choice for the device, kept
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
  const body = (
    <>
      <span className={cn("min-w-0", cards ? "w-full pr-7" : "flex-1")}>
        <span
          className={cn(
            "block text-sm font-medium",
            cards ? "line-clamp-3" : "truncate",
            muted ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {title || "Sans description"}
        </span>
        {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
        {badge && <span className="mt-1 flex flex-wrap gap-1">{badge}</span>}
      </span>
      {amount && (
        <span className={cn("shrink-0 text-sm font-medium tabular-nums text-foreground", cards && "mt-auto pt-1")}>
          {amount}
        </span>
      )}
    </>
  );
  const inner = cn(
    "min-w-0 flex-1 p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 rounded-lg",
    cards ? "flex flex-col items-start gap-1" : "flex items-center gap-3",
  );
  return (
    <div
      className={cn(
        "relative flex rounded-lg border bg-card lg:hidden",
        cards ? "h-full" : "items-center",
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

/** The container of the lines on a phone: one column for the list, two for the cards. */
export function lineContainerClass(view: LineView): string {
  return view === "cartes" ? "grid grid-cols-2 gap-2 lg:hidden" : "space-y-2 lg:hidden";
}
