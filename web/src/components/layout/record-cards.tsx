"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { ArrowDown, ArrowUp, ImageOff, LayoutGrid, List, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * A list shown as cards instead of rows, and what goes with it: the Liste / Cartes switch and
 * the choice of what each card shows. Both are remembered per list, in this browser, so the
 * list opens the way it was left.
 */

export type ViewStyle = "liste" | "cartes";

/** One piece of information a card can show. */
export interface CardField<T> {
  key: string;
  label: string;
  cell: (row: T) => React.ReactNode;
  /** Off until somebody turns it on. */
  hiddenByDefault?: boolean;
  /** Always shown: the card's title. */
  locked?: boolean;
}

const EVENT = "vexta-record-cards";

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the choice lasts as long as the page.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** The phone width, under Tailwind's md breakpoint. */
const PHONE = "(max-width: 767px)";

function subscribePhone(callback: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

/**
 * Rows or cards for one list. Until somebody chooses, a phone gets cards — a table that wide
 * only scrolls sideways there — and a larger screen gets the list.
 */
export function useViewStyle(id: string): [ViewStyle, (value: ViewStyle) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(`vexta.table-view.${id}`),
    () => null,
  );
  const phone = useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
  const view: ViewStyle = raw === "cartes" || raw === "liste" ? raw : phone ? "cartes" : "liste";
  return [view, (value) => write(`vexta.table-view.${id}`, value)];
}

/** Which fields the cards of one list show, in what order. */
export function useCardFields<T>(id: string, fields: CardField<T>[]) {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(`vexta.card-fields.${id}`),
    () => null,
  );
  const signature = fields.map((field) => `${field.key}${field.hiddenByDefault ? "-" : ""}`).join("|");

  const layout = useMemo(() => {
    const known = signature.split("|").map((part) => part.replace(/-$/, ""));
    const hiddenByDefault = signature
      .split("|")
      .filter((part) => part.endsWith("-"))
      .map((part) => part.slice(0, -1));
    let stored: { order?: string[]; hidden?: string[] } = {};
    if (raw) {
      try {
        stored = JSON.parse(raw) as typeof stored;
      } catch {
        stored = {};
      }
    }
    // Fields added since the choice was saved go at the end; removed ones are dropped.
    const order = (stored.order ?? []).filter((key) => known.includes(key));
    for (const key of known) if (!order.includes(key)) order.push(key);
    const hidden = (stored.hidden ?? hiddenByDefault).filter((key) => known.includes(key));
    return { order, hidden };
  }, [raw, signature]);

  const byKey = new Map(fields.map((field) => [field.key, field]));
  const shown = layout.order
    .map((key) => byKey.get(key))
    .filter((field): field is CardField<T> => Boolean(field && (field.locked || !layout.hidden.includes(field.key))));

  return {
    order: layout.order,
    hidden: layout.hidden,
    shown,
    save: (next: { order: string[]; hidden: string[] } | null) =>
      write(`vexta.card-fields.${id}`, next ? JSON.stringify(next) : null),
  };
}

/** The Liste / Cartes switch. */
export function ViewStyleToggle({ value, onChange }: { value: ViewStyle; onChange: (value: ViewStyle) => void }) {
  return (
    <div className="flex items-center rounded-lg border border-border bg-card p-0.5" role="group" aria-label="Affichage">
      {(
        [
          { value: "liste", label: "Liste", icon: List },
          { value: "cartes", label: "Cartes", icon: LayoutGrid },
        ] as const
      ).map((option) => {
        const Icon = option.icon;
        return (
          <Tooltip key={option.value}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={option.label}
                  aria-pressed={value === option.value}
                  onClick={() => onChange(option.value)}
                  className={cn(
                    "flex size-7 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    value === option.value
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                />
              }
            >
              <Icon className="size-4" />
            </TooltipTrigger>
            <TooltipContent>{option.label}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** The button that opens the choice of what the cards show. */
export function CardFieldsButton<T>({ id, fields }: { id: string; fields: CardField<T>[] }) {
  const [open, setOpen] = useState(false);
  const { order, hidden, save } = useCardFields(id, fields);
  const byKey = new Map(fields.map((field) => [field.key, field]));

  function move(index: number, by: number) {
    const next = [...order];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    save({ order: next, hidden });
  }

  function toggle(key: string, shown: boolean) {
    save({ order, hidden: shown ? hidden.filter((item) => item !== key) : [...hidden, key] });
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={<Button variant="outline" size="icon" aria-label="Champs de la carte" onClick={() => setOpen(true)} />}
        >
          <SlidersHorizontal />
        </TooltipTrigger>
        <TooltipContent>Champs de la carte</TooltipContent>
      </Tooltip>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Champs de la carte</DialogTitle>
            <DialogDescription>
              Choisissez ce que chaque carte affiche, et dans quel ordre. Le premier champ coché sert de titre.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1">
            {order.map((key, index) => {
              const field = byKey.get(key);
              if (!field) return null;
              const shown = field.locked || !hidden.includes(key);
              return (
                <li key={key} className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-muted/50">
                  <Checkbox
                    id={`card-field-${id}-${key}`}
                    checked={shown}
                    disabled={field.locked}
                    onCheckedChange={(checked) => toggle(key, checked === true)}
                  />
                  <label htmlFor={`card-field-${id}-${key}`} className="flex-1 text-sm">
                    {field.label}
                  </label>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Monter ${field.label}`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Descendre ${field.label}`}
                    disabled={index === order.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown />
                  </Button>
                </li>
              );
            })}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => save(null)}>
              Réinitialiser
            </Button>
            <Button onClick={() => setOpen(false)}>Fermer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Clicks on a link, a button or a field inside a card are theirs, not the card's. */
function fromControl(event: React.SyntheticEvent) {
  return Boolean(
    (event.target as HTMLElement).closest(
      "a,button,input,select,textarea,label,[role=menuitem],[role=checkbox],[data-slot=checkbox],[data-card-control]",
    ),
  );
}

/** The rows of a list as cards, each showing the fields chosen for this list. */
export function RecordCards<T>({
  id,
  fields,
  rows,
  getRowId,
  rowLabel,
  onOpen,
  actions,
  selection,
  image,
  empty = "Aucune ligne ne correspond à ces filtres.",
}: {
  /** Names the stored choice of fields. */
  id: string;
  fields: CardField<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  rowLabel: (row: T) => string;
  onOpen?: (row: T) => void;
  /** The card's menu, top right. */
  actions?: (row: T) => React.ReactNode;
  /** Tick boxes, when the list has bulk actions. */
  selection?: { isSelected: (row: T) => boolean; toggle: (row: T, on: boolean) => void };
  /** A picture across the top of each card; a card without one shows a placeholder. */
  image?: (row: T) => string | null | undefined;
  empty?: string;
}) {
  const { shown } = useCardFields(id, fields);

  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card py-8 text-center text-sm text-muted-foreground">{empty}</div>
    );
  }

  const [title, ...rest] = shown;

  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((row) => {
        const selected = selection?.isSelected(row) ?? false;
        return (
          <li
            key={getRowId(row)}
            tabIndex={onOpen ? 0 : undefined}
            role={onOpen ? "link" : undefined}
            aria-label={onOpen ? rowLabel(row) : undefined}
            data-state={selected ? "selected" : undefined}
            onClick={(event) => {
              if (onOpen && !fromControl(event)) onOpen(row);
            }}
            onKeyDown={(event) => {
              if (onOpen && event.key === "Enter" && event.target === event.currentTarget) onOpen(row);
            }}
            className={cn(
              "flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-sm data-[state=selected]:border-primary data-[state=selected]:bg-primary/5",
              onOpen &&
                "cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            )}
          >
            {image && <CardImage src={image(row)} />}
            <div className="flex items-start gap-2">
              {selection && (
                // Its own target, with room around it: a thumb that lands near the box ticks it
                // instead of opening the record.
                <span data-card-control className="-m-2 flex p-2" onClick={(event) => event.stopPropagation()}>
                  <Checkbox
                    aria-label={`Sélectionner ${rowLabel(row)}`}
                    checked={selected}
                    onCheckedChange={(checked) => selection.toggle(row, checked === true)}
                    className="mt-0.5"
                  />
                </span>
              )}
              <div className="min-w-0 flex-1 font-medium text-foreground">{title?.cell(row)}</div>
              {actions && (
                <div data-card-control className="-my-1 -mr-1 shrink-0">
                  {actions(row)}
                </div>
              )}
            </div>
            {rest.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                {rest.map((field) => (
                  <div key={field.key} className="contents">
                    <dt className="text-muted-foreground">{field.label}</dt>
                    <dd className="min-w-0 text-right break-words text-foreground">{field.cell(row)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CardImage({ src }: { src: string | null | undefined }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="-mx-3 -mt-3 mb-1 flex aspect-[4/3] items-center justify-center overflow-hidden rounded-t-lg border-b border-border bg-muted/40">
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className="size-full object-contain" />
      ) : (
        <ImageOff className="size-6 text-muted-foreground/60" />
      )}
    </div>
  );
}
