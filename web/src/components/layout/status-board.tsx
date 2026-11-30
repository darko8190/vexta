"use client";

import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Columns3, List } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { BulkActionBar, useRowSelection, type BulkAction } from "@/components/layout/bulk-actions";
import { api, ApiError } from "@/lib/api";
import type { PagedResult } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface BoardColumn<K extends string> {
  key: K;
  label: string;
  icon?: ReactNode;
}

/** What a column shows at most; past that, the list view and its pages take over. */
const PER_COLUMN = 100;

/**
 * Records as a board, one column per state.
 *
 * A record moves to another column by dragging it, or from its « Déplacer » menu on a touch
 * screen where dragging is awkward — when the page says how (onMove). A column's box ticks every
 * record in it, and the bar above then runs the list's own group actions on them (envoyer,
 * supprimer…), one record at a time like the list does.
 */
export function StatusBoard<T, K extends string>({
  queryKey,
  columns,
  path,
  search,
  getId,
  getTitle,
  href,
  columnOf,
  renderCard,
  canMove,
  onMove,
  bulkActions,
  minColumnWidth = "16rem",
}: {
  /** Prefix of the cache keys; also what a move refreshes. */
  queryKey: string;
  columns: BoardColumn<K>[];
  /** The paged list request for one column (page and size are added). */
  path: (column: K, search: string, page: { page: number; pageSize: number }) => string;
  search: string;
  getId: (row: T) => string;
  getTitle: (row: T) => string;
  href: (row: T) => string;
  columnOf: (row: T) => K;
  renderCard: (row: T) => ReactNode;
  canMove?: (row: T, target: K) => boolean;
  onMove?: (row: T, target: K) => Promise<unknown>;
  bulkActions?: BulkAction<T>[];
  minColumnWidth?: string;
}) {
  const queryClient = useQueryClient();
  const [dragged, setDragged] = useState<T | null>(null);
  const [over, setOver] = useState<K | null>(null);
  const [moving, setMoving] = useState<string | null>(null);

  const results = useQueries({
    queries: columns.map((column) => ({
      queryKey: [queryKey, "tableau", column.key, search],
      queryFn: () => api.get<PagedResult<T>>(path(column.key, search, { page: 1, pageSize: PER_COLUMN })),
      placeholderData: (previous: PagedResult<T> | undefined) => previous,
    })),
  });

  const all = results.flatMap((result) => result.data?.items ?? []);
  const selection = useRowSelection(all, getId);
  const selectable = Boolean(bulkActions && bulkActions.length > 0);

  const movable = (row: T, target: K) =>
    Boolean(onMove) && columnOf(row) !== target && (canMove?.(row, target) ?? true);

  // A card opens on a click and moves only after being held: a quick press is a click, never a
  // drag started by accident while scrolling or picking a card.
  const router = useRouter();
  const pressedAt = useRef(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [held, setHeld] = useState<string | null>(null);

  function press(id: string, at: number) {
    pressedAt.current = at;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => setHeld(id), HOLD_MS);
  }

  function release() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setHeld(null);
  }

  async function move(row: T, target: K) {
    if (!onMove || !movable(row, target)) return;
    setMoving(getId(row));
    try {
      await onMove(row, target);
      toast.success(`${getTitle(row)} → ${columns.find((c) => c.key === target)?.label}`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Le déplacement n'a pas pu se faire.");
    } finally {
      setMoving(null);
      void queryClient.invalidateQueries({ queryKey: [queryKey] });
    }
  }

  const actions = (bulkActions ?? []).map((action) => ({
    ...action,
    finish: async () => {
      await action.finish?.();
      await queryClient.invalidateQueries({ queryKey: [queryKey] });
    },
  }));

  return (
    <div>
      {selectable && <BulkActionBar selection={selection} actions={actions} />}
      <div className="-mx-4 overflow-x-auto px-4 pb-2">
        <div
          className="grid gap-3"
          style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(${minColumnWidth}, 1fr))` }}
        >
          {columns.map((column, index) => {
            const result = results[index];
            const items = result.data?.items ?? [];
            const total = result.data?.totalCount ?? 0;
            const droppable = dragged !== null && movable(dragged, column.key);
            const ticked = items.filter((row) => selection.isSelected(row)).length;

            return (
              <section
                key={column.key}
                aria-label={column.label}
                className={cn(
                  "flex min-h-64 flex-col rounded-lg border border-border bg-muted/40 transition-colors",
                  droppable && "border-dashed border-primary/50",
                  droppable && over === column.key && "bg-primary/5",
                )}
                onDragOver={(event) => {
                  if (!droppable) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setOver(column.key);
                }}
                onDragLeave={() => setOver((current) => (current === column.key ? null : current))}
                onDrop={(event) => {
                  event.preventDefault();
                  setOver(null);
                  if (dragged) void move(dragged, column.key);
                  setDragged(null);
                }}
              >
                <header className="flex items-center gap-2 border-b border-border px-3 py-2">
                  {selectable && (
                    <Checkbox
                      aria-label={`Sélectionner tout « ${column.label} »`}
                      disabled={items.length === 0}
                      checked={items.length > 0 && ticked === items.length}
                      indeterminate={ticked > 0 && ticked < items.length}
                      onCheckedChange={(checked) => selection.toggleMany(items, checked === true)}
                    />
                  )}
                  <h2 className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-sm font-semibold text-foreground">
                    {column.icon}
                    {column.label}
                  </h2>
                  <span className="rounded-full bg-background px-2 text-xs text-muted-foreground tabular-nums">{total}</span>
                </header>

                <div className="flex flex-1 flex-col gap-2 p-2">
                  {result.isLoading ? (
                    Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)
                  ) : items.length === 0 ? (
                    <p className="px-1 py-6 text-center text-xs text-muted-foreground">Rien ici</p>
                  ) : (
                    items.map((row) => {
                      const id = getId(row);
                      const targets = columns.filter((target) => movable(row, target.key));
                      return (
                        <article
                          key={id}
                          draggable={Boolean(onMove)}
                          onPointerDown={(event) => {
                            if (event.button === 0) press(id, event.timeStamp);
                          }}
                          onPointerUp={release}
                          onPointerCancel={release}
                          onClick={(event) => {
                            // The checkbox, the title link and the move menu do their own thing.
                            if ((event.target as HTMLElement).closest("a, button, input, [role=checkbox], [role=menuitem]")) return;
                            // Held without moving: that was the start of a drag, not a click.
                            if (event.timeStamp - pressedAt.current >= HOLD_MS) return;
                            router.push(href(row));
                          }}
                          onDragStart={(event) => {
                            if (event.timeStamp - pressedAt.current < HOLD_MS) {
                              event.preventDefault();
                              return;
                            }
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", id);
                            setDragged(row);
                          }}
                          onDragEnd={() => {
                            setDragged(null);
                            setOver(null);
                            release();
                          }}
                          className={cn(
                            "cursor-pointer rounded-md border border-border bg-card p-3 shadow-xs transition-[box-shadow,transform] hover:border-primary/40",
                            held === id && onMove && "cursor-grabbing shadow-md ring-2 ring-primary/40 motion-safe:scale-[1.01]",
                            selection.isSelected(row) && "border-primary/50 bg-primary/5",
                            (moving === id || (dragged && getId(dragged) === id)) && "opacity-50",
                          )}
                        >
                          <div className="flex items-start gap-2">
                            {selectable && (
                              <Checkbox
                                className="mt-0.5"
                                aria-label={`Sélectionner ${getTitle(row)}`}
                                checked={selection.isSelected(row)}
                                onCheckedChange={(checked) => selection.toggle(row, checked === true)}
                              />
                            )}
                            <Link
                              href={href(row)}
                              draggable={false}
                              className="min-w-0 flex-1 text-sm font-medium text-foreground underline-offset-4 hover:underline"
                            >
                              <span className="block truncate">{getTitle(row)}</span>
                            </Link>
                            {targets.length > 0 && (
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  render={<Button variant="ghost" size="icon-xs" aria-label={`Déplacer ${getTitle(row)}`} />}
                                >
                                  <ArrowRightLeft />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  {targets.map((target) => (
                                    <DropdownMenuItem key={target.key} onClick={() => void move(row, target.key)}>
                                      Vers « {target.label} »
                                    </DropdownMenuItem>
                                  ))}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </div>
                          <div className={cn(selectable && "pl-6")}>{renderCard(row)}</div>
                        </article>
                      );
                    })
                  )}
                  {total > items.length && (
                    <p className="px-1 text-center text-xs text-muted-foreground">
                      + {total - items.length} autres — utilisez la recherche ou la vue liste
                    </p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** How long a card is held before it can be dragged. */
const HOLD_MS = 250;

const VIEW_EVENT = "vexta-board-view";

function subscribeView(callback: () => void) {
  window.addEventListener(VIEW_EVENT, callback);
  return () => window.removeEventListener(VIEW_EVENT, callback);
}

/** The list ↔ board switch, remembered per page on this device. */
export function useBoardView(page: string) {
  const key = `vexta.board-view.${page}`;
  const view = useSyncExternalStore(
    subscribeView,
    () => {
      try {
        return window.localStorage.getItem(key) === "tableau" ? "tableau" : "liste";
      } catch {
        return "liste";
      }
    },
    () => "liste" as const,
  );
  const setView = (next: "liste" | "tableau") => {
    try {
      window.localStorage.setItem(key, next);
    } catch {
      // Storage blocked: nothing to remember it in.
    }
    window.dispatchEvent(new Event(VIEW_EVENT));
  };
  return [view, setView] as const;
}

/** The two buttons that switch a page between its list and its board. */
export function BoardViewToggle({
  view,
  onChange,
  boardLabel = "Tableau par état",
}: {
  view: "liste" | "tableau";
  onChange: (next: "liste" | "tableau") => void;
  boardLabel?: string;
}) {
  return (
    <div className="flex rounded-lg border border-border p-0.5" role="group" aria-label="Affichage">
      <Button
        variant={view === "liste" ? "secondary" : "ghost"}
        size="icon-sm"
        aria-label="Liste"
        aria-pressed={view === "liste"}
        title="Liste"
        onClick={() => onChange("liste")}
      >
        <List />
      </Button>
      <Button
        variant={view === "tableau" ? "secondary" : "ghost"}
        size="icon-sm"
        aria-label={boardLabel}
        aria-pressed={view === "tableau"}
        title={boardLabel}
        onClick={() => onChange("tableau")}
      >
        <Columns3 />
      </Button>
    </div>
  );
}
