"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { AlertCircle, ArrowDown, ArrowUp, Check, Columns3, LayoutGrid, List, ListFilter, Pencil, X } from "lucide-react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ClickableRow } from "@/components/layout/clickable-row";
import {
  BulkActionBar,
  SelectAllHead,
  SelectRowCell,
  useRowSelection,
  type BulkAction,
} from "@/components/layout/bulk-actions";
import { SortableHead } from "@/components/layout/sortable-head";
import type { SortState } from "@/lib/table-sort";
import { TableFiltersSheet, type FilterableColumn } from "@/components/layout/table-filters-sheet";
import { isActive, type ColumnFilterType, type ColumnFilterValue, type TableFilters } from "@/lib/table-filters";
import { useTableLayout } from "@/hooks/use-table-layout";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface DataColumnEdit<T> {
  type: "text" | "number" | "date" | "select";
  /** The stored value as the editor shows it. */
  value: (row: T) => string;
  options?: { value: string; label: string }[];
}

export interface DataColumn<T> {
  key: string;
  label: string;
  cell: (row: T) => React.ReactNode;
  headClassName?: string;
  cellClassName?: string;
  /** Off until somebody turns it on in Colonnes. */
  hiddenByDefault?: boolean;
  /** The column that identifies the row; it cannot be hidden. */
  locked?: boolean;
  /** Editable in the table's edit mode. */
  edit?: DataColumnEdit<T>;
  /** Sortable from its heading. The list sends the key to the API as tri / ordre. */
  sortable?: boolean;
  /** Filterable, with a field of this kind. The list sends it to the API under the column's key. */
  filter?: { type: ColumnFilterType; options?: { value: string; label: string }[] };
}

/** What an active filter reads as, on its chip. */
function describe(column: { label: string; filter?: DataColumn<unknown>["filter"] }, value: ColumnFilterValue): string {
  const type = column.filter?.type;
  if (type === "select") {
    const labels = (value.values ?? []).map(
      (v) => column.filter?.options?.find((option) => option.value === v)?.label ?? v,
    );
    return `${column.label} : ${labels.length > 2 ? `${labels.slice(0, 2).join(", ")} +${labels.length - 2}` : labels.join(", ")}`;
  }
  if (type === "text") return `${column.label} : « ${value.text} »`;
  const low = type === "date" ? value.from : value.min;
  const high = type === "date" ? value.to : value.max;
  if (low && high) return `${column.label} : ${low} à ${high}`;
  if (low) return `${column.label} ≥ ${low}`;
  return `${column.label} ≤ ${high}`;
}

type RowState = "idle" | "saving" | "saved" | "error";

// Rows or cards, per list, remembered in this browser so the list opens the way it was left.
type ViewStyle = "liste" | "cartes";
const VIEW_EVENT = "vexta-table-view";

function subscribeView(callback: () => void) {
  window.addEventListener(VIEW_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(VIEW_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function readView(id: string): ViewStyle {
  try {
    return window.localStorage.getItem(`vexta.table-view.${id}`) === "cartes" ? "cartes" : "liste";
  } catch {
    return "liste";
  }
}

function writeView(id: string, value: ViewStyle) {
  try {
    window.localStorage.setItem(`vexta.table-view.${id}`, value);
  } catch {
    // Storage blocked: the choice lasts as long as the page.
  }
  window.dispatchEvent(new Event(VIEW_EVENT));
}

/** Clicks on a link, a button or a field inside a card are theirs, not the card's. */
function fromControl(event: React.SyntheticEvent) {
  return Boolean((event.target as HTMLElement).closest("a,button,input,select,textarea,label,[role=menuitem]"));
}

/**
 * A list as a table, with what a spreadsheet user expects of one.
 *
 * - Colonnes: show, hide and reorder the columns. Remembered per table, in this browser.
 * - Modifier: every editable cell becomes a field, row by row. A row saves itself when focus
 *   leaves it with something changed — the way a spreadsheet commits a line — and Échap puts the
 *   row back. Outside edit mode a press on a row opens its record, as everywhere else.
 */
export function DataTable<T>({
  id,
  columns,
  rows,
  getRowId,
  rowLabel,
  onOpen,
  onSaveRow,
  actions,
  toolbarStart,
  filters,
  onFiltersChange,
  sort,
  onSortChange,
  bulkActions,
}: {
  /** Names the stored column layout. */
  id: string;
  columns: DataColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  rowLabel: (row: T) => string;
  onOpen?: (row: T) => void;
  /** Saves one edited row; given only the fields that changed. Omitted: no edit mode. */
  onSaveRow?: (row: T, changes: Record<string, string>) => Promise<void>;
  /** The last cell of each row, outside edit mode: the row's menu. */
  actions?: (row: T) => React.ReactNode;
  /** What sits at the left of the toolbar, usually the search. */
  toolbarStart?: React.ReactNode;
  /** The column filters, held by the page because they go to the API with the page's query. */
  filters?: TableFilters;
  onFiltersChange?: (filters: TableFilters) => void;
  /** The sort, held by the page like the filters, because it goes to the API. */
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  /** What can be done to several ticked rows at once. Omitted: no tick boxes. */
  bulkActions?: BulkAction<T>[];
}) {
  const { layout, save } = useTableLayout(
    id,
    columns.map((column) => column.key),
    columns.filter((column) => column.hiddenByDefault).map((column) => column.key),
  );
  const [editing, setEditing] = useState(false);
  const storedView = useSyncExternalStore(subscribeView, () => readView(id), () => "liste" as ViewStyle);
  // Edit mode is a spreadsheet: it always shows rows.
  const view: ViewStyle = editing ? "liste" : storedView;
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const selection = useRowSelection(rows, getRowId);
  const selectable = Boolean(bulkActions?.length) && !editing;

  const byKey = new Map(columns.map((column) => [column.key, column]));
  const visible = layout.order
    .map((key) => byKey.get(key)!)
    .filter((column) => column && (column.locked || !layout.hidden.includes(column.key)));
  const canEdit = Boolean(onSaveRow) && columns.some((column) => column.edit);

  // The columns of the view, as the person has arranged it: a filter on a column they have
  // hidden would narrow the list by something they cannot see.
  const filterable: FilterableColumn[] = onFiltersChange
    ? visible
        .filter((column) => column.filter)
        .map((column) => ({ key: column.key, label: column.label, type: column.filter!.type, options: column.filter!.options }))
    : [];
  const active = Object.entries(filters ?? {}).filter(([key, value]) => isActive(value) && byKey.has(key));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">{toolbarStart}</div>
        {canEdit && (
          <Button variant={editing ? "default" : "outline"} onClick={() => setEditing((value) => !value)}>
            {editing ? <Check /> : <Pencil />}
            {editing ? "Terminer" : "Modifier"}
          </Button>
        )}
        {filterable.length > 0 && (
          <Button variant="outline" onClick={() => setFiltersOpen(true)}>
            <ListFilter />
            Filtres
            {active.length > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">
                {active.length}
              </span>
            )}
          </Button>
        )}
        {!editing && (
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
                        aria-pressed={view === option.value}
                        onClick={() => writeView(id, option.value)}
                        className={cn(
                          "flex size-7 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                          view === option.value ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground hover:text-foreground",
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
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button variant="outline" size="icon" aria-label="Colonnes" onClick={() => setColumnsOpen(true)} />
            }
          >
            <Columns3 />
          </TooltipTrigger>
          <TooltipContent>Colonnes</TooltipContent>
        </Tooltip>
      </div>

      {active.length > 0 && onFiltersChange && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {active.map(([key, value]) => (
            <span
              key={key}
              className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-muted/40 py-0.5 pr-1 pl-2.5 text-xs text-foreground"
            >
              <span className="truncate">{describe(byKey.get(key)! as DataColumn<unknown>, value)}</span>
              <button
                type="button"
                aria-label={`Retirer le filtre ${byKey.get(key)!.label}`}
                className="rounded-full p-0.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                onClick={() => {
                  const next = { ...filters };
                  delete next[key];
                  onFiltersChange(next);
                }}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
          <Button variant="ghost" size="sm" onClick={() => onFiltersChange({})}>
            Tout effacer
          </Button>
        </div>
      )}

      {editing && (
        <p className="mb-2 text-xs text-muted-foreground">
          Chaque ligne s&apos;enregistre quand vous la quittez. Échap annule les changements de la ligne.
        </p>
      )}

      {selectable && <BulkActionBar selection={selection} actions={bulkActions!} />}

      {view === "cartes" ? (
        rows.length === 0 ? (
          <div className="rounded-lg border border-border bg-card py-8 text-center text-sm text-muted-foreground">
            Aucune ligne ne correspond à ces filtres.
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((row) => {
              const [title, ...rest] = visible;
              const selected = selectable && selection.isSelected(row);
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
                  <div className="flex items-start gap-2">
                    {selectable && (
                      <Checkbox
                        aria-label={`Sélectionner ${rowLabel(row)}`}
                        checked={selection.isSelected(row)}
                        onCheckedChange={(checked) => selection.toggle(row, checked === true)}
                        className="mt-0.5"
                      />
                    )}
                    <div className="min-w-0 flex-1 font-medium text-foreground">{title?.cell(row)}</div>
                    {actions && <div className="-my-1 -mr-1 shrink-0">{actions(row)}</div>}
                  </div>
                  {rest.length > 0 && (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                      {rest.map((column) => (
                        <div key={column.key} className="contents">
                          <dt className="text-muted-foreground">{column.label}</dt>
                          <dd className="min-w-0 truncate text-right text-foreground">{column.cell(row)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        )
      ) : (
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              {selectable && <SelectAllHead selection={selection} />}
              {visible.map((column) =>
                column.sortable && onSortChange && !editing ? (
                  <SortableHead
                    key={column.key}
                    label={column.label}
                    sortKey={column.key}
                    sort={sort}
                    onSort={onSortChange}
                    className={column.headClassName}
                  />
                ) : (
                  <TableHead key={column.key} className={column.headClassName}>
                    {column.label}
                  </TableHead>
                ),
              )}
              {(actions || editing) && <TableHead className="w-10" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={visible.length + 2} className="py-8 text-center text-sm text-muted-foreground">
                  Aucune ligne ne correspond à ces filtres.
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) =>
              editing ? (
                <EditableRow
                  key={getRowId(row)}
                  row={row}
                  columns={visible}
                  onSave={(changes) => onSaveRow!(row, changes)}
                />
              ) : onOpen ? (
                <ClickableRow
                  key={getRowId(row)}
                  label={rowLabel(row)}
                  onOpen={() => onOpen(row)}
                  data-state={selectable && selection.isSelected(row) ? "selected" : undefined}
                >
                  {selectable && <SelectRowCell selection={selection} row={row} label={rowLabel(row)} />}
                  {visible.map((column) => (
                    <TableCell key={column.key} className={column.cellClassName}>
                      {column.cell(row)}
                    </TableCell>
                  ))}
                  {actions && <TableCell>{actions(row)}</TableCell>}
                </ClickableRow>
              ) : (
                <TableRow key={getRowId(row)} data-state={selectable && selection.isSelected(row) ? "selected" : undefined}>
                  {selectable && <SelectRowCell selection={selection} row={row} label={rowLabel(row)} />}
                  {visible.map((column) => (
                    <TableCell key={column.key} className={column.cellClassName}>
                      {column.cell(row)}
                    </TableCell>
                  ))}
                  {actions && <TableCell>{actions(row)}</TableCell>}
                </TableRow>
              ),
            )}
          </TableBody>
        </Table>
      </div>
      )}

      {onFiltersChange && (
        <TableFiltersSheet
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          columns={filterable}
          filters={filters ?? {}}
          onApply={onFiltersChange}
        />
      )}

      <ColumnsDialog
        open={columnsOpen}
        onOpenChange={setColumnsOpen}
        columns={columns}
        order={layout.order}
        hidden={layout.hidden}
        onChange={(order, hidden) => save({ order, hidden })}
        onReset={() => save(null)}
      />
    </div>
  );
}

function EditableRow<T>({
  row,
  columns,
  onSave,
}: {
  row: T;
  columns: DataColumn<T>[];
  onSave: (changes: Record<string, string>) => Promise<void>;
}) {
  const initial = () =>
    Object.fromEntries(columns.filter((c) => c.edit).map((c) => [c.key, c.edit!.value(row)]));
  const [draft, setDraft] = useState<Record<string, string>>(initial);
  const [state, setState] = useState<RowState>("idle");
  const rowRef = useRef<HTMLTableRowElement>(null);

  function changes() {
    const stored = initial();
    return Object.fromEntries(Object.entries(draft).filter(([key, value]) => stored[key] !== value));
  }

  async function commit() {
    const changed = changes();
    if (Object.keys(changed).length === 0) return;
    setState("saving");
    try {
      await onSave(changed);
      setState("saved");
    } catch (error) {
      setState("error");
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer cette ligne.");
    }
  }

  return (
    <TableRow
      ref={rowRef}
      className={cn(state === "error" && "bg-destructive/5")}
      onBlur={(event) => {
        // Only when focus leaves the row altogether: moving between its own cells is editing.
        if (rowRef.current?.contains(event.relatedTarget as Node | null)) return;
        void commit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setDraft(initial());
          setState("idle");
        }
        if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") {
          event.preventDefault();
          // Down to the same column on the next row, as in a spreadsheet.
          const cell = (event.target as HTMLElement).closest("td");
          const index = cell ? Array.from(cell.parentElement!.children).indexOf(cell) : -1;
          const next = rowRef.current?.nextElementSibling?.children[index]?.querySelector<HTMLElement>("input,select");
          if (next) next.focus();
          else (event.target as HTMLElement).blur();
        }
      }}
    >
      {columns.map((column) => (
        <TableCell key={column.key} className={cn(column.cellClassName, column.edit && "py-1")}>
          {column.edit ? (
            column.edit.type === "select" ? (
              <select
                aria-label={column.label}
                value={draft[column.key]}
                onChange={(event) => setDraft((current) => ({ ...current, [column.key]: event.target.value }))}
                className="h-8 w-full min-w-28 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {column.edit.options?.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                aria-label={column.label}
                type={column.edit.type}
                step={column.edit.type === "number" ? "0.01" : undefined}
                value={draft[column.key]}
                onChange={(event) => setDraft((current) => ({ ...current, [column.key]: event.target.value }))}
                className="h-8 min-w-28"
              />
            )
          ) : (
            column.cell(row)
          )}
        </TableCell>
      ))}
      <TableCell className="w-10">
        {state === "saving" && <Spinner />}
        {state === "saved" && <Check className="size-4 text-muted-foreground" aria-label="Enregistrée" />}
        {state === "error" && <AlertCircle className="size-4 text-destructive" aria-label="Non enregistrée" />}
      </TableCell>
    </TableRow>
  );
}

function ColumnsDialog<T>({
  open,
  onOpenChange,
  columns,
  order,
  hidden,
  onChange,
  onReset,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  columns: DataColumn<T>[];
  order: string[];
  hidden: string[];
  onChange: (order: string[], hidden: string[]) => void;
  onReset: () => void;
}) {
  const byKey = new Map(columns.map((column) => [column.key, column]));

  function move(index: number, by: number) {
    const next = [...order];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    onChange(next, hidden);
  }

  function toggle(key: string, shown: boolean) {
    onChange(order, shown ? hidden.filter((item) => item !== key) : [...hidden, key]);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Colonnes</DialogTitle>
          <DialogDescription>Choisissez les colonnes affichées et leur ordre.</DialogDescription>
        </DialogHeader>
        <ul className="space-y-1">
          {order.map((key, index) => {
            const column = byKey.get(key);
            if (!column) return null;
            const shown = column.locked || !hidden.includes(key);
            return (
              <li key={key} className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-muted/50">
                <Checkbox
                  id={`column-${key}`}
                  checked={shown}
                  disabled={column.locked}
                  onCheckedChange={(checked) => toggle(key, checked === true)}
                />
                <label htmlFor={`column-${key}`} className="flex-1 text-sm">
                  {column.label}
                </label>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Monter ${column.label}`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Descendre ${column.label}`}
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
          <Button variant="outline" onClick={onReset}>
            Réinitialiser
          </Button>
          <Button onClick={() => onOpenChange(false)}>Fermer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
