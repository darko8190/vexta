"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  GripVertical,
  Minus,
  Table2,
  Undo2,
  Hash,
  ImageIcon,
  ImagePlus,
  Link2,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
  X,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { RequiredMark } from "@/components/ui/required-mark";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TableSource } from "@/components/dashboard/table-sources";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import {
  useDashboardWidgetsQuery,
  useSaveDashboardDisposition,
  type DashboardWidget,
  type WidgetKind,
  type WidgetLink,
  type WidgetSettings,
  type WidgetSize,
} from "@/hooks/use-dashboard-widgets";
import { useMediaUrl, useUploadMedia } from "@/hooks/use-media";
import { api, ApiError } from "@/lib/api";
import { ex } from "@/lib/placeholders";
import { cn } from "@/lib/utils";

/** A figure a « Statistique » widget can show. Computed by the dashboard that hosts the widgets. */
export interface WidgetMetric {
  key: string;
  label: string;
  value: number | null | undefined;
  format: "argent" | "nombre" | "heures";
  href?: string;
}

/** A month-by-month series a « Graphique » widget can draw. */
export interface WidgetSeries {
  key: string;
  label: string;
  format: "argent" | "nombre";
  points: { label: string; value: number }[];
}

const money = new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const number = new Intl.NumberFormat("fr-CA", { maximumFractionDigits: 1 });

function formatValue(value: number, format: WidgetMetric["format"]) {
  if (format === "argent") return money.format(value);
  if (format === "heures") return `${number.format(value)} h`;
  return number.format(value);
}

const KINDS: { value: WidgetKind; label: string; text: string; icon: typeof Hash }[] = [
  { value: "Statistique", label: "Statistique", text: "Un chiffre que vous suivez.", icon: Hash },
  { value: "Graphique", label: "Graphique", text: "Une courbe ou des barres, mois par mois.", icon: BarChart3 },
  { value: "Image", label: "Image", text: "Une photo, un logo, un rappel visuel.", icon: ImageIcon },
  { value: "Note", label: "Note", text: "Un mot pour vous-même.", icon: StickyNote },
  { value: "Liens", label: "Liens rapides", text: "Vos raccourcis vers les écrans utilisés.", icon: Link2 },
  { value: "Tableau", label: "Tableau", text: "Les dernières lignes d'une liste : factures, produits…", icon: Table2 },
];

const SIZES: { value: WidgetSize; label: string }[] = [
  { value: "Petit", label: "Petit" },
  { value: "Moyen", label: "Moyen" },
  { value: "Large", label: "Large" },
  { value: "Grand", label: "Pleine largeur" },
];
const SIZE_ORDER: WidgetSize[] = ["Petit", "Moyen", "Large", "Grand"];

const SPAN: Record<WidgetSize, string> = {
  Petit: "col-span-1",
  Moyen: "col-span-1 sm:col-span-2",
  Large: "col-span-1 sm:col-span-2 lg:col-span-3",
  Grand: "col-span-1 sm:col-span-2 lg:col-span-4",
};

const ROW_CHOICES = [
  { value: "5", label: "5 lignes" },
  { value: "10", label: "10 lignes" },
  { value: "20", label: "20 lignes" },
];

/** One of the dashboard's own sections, offered as a widget. */
export interface DashboardBlock {
  key: string;
  label: string;
  size: WidgetSize;
  render: () => ReactNode;
}

/** A tile on the board while it is being arranged. `uid` is stable across the edit. */
interface BoardItem {
  uid: string;
  id: string | null;
  kind: WidgetKind;
  title: string | null;
  settings: WidgetSettings;
  size: WidgetSize;
}

type WidgetValues = Pick<BoardItem, "kind" | "title" | "settings" | "size">;

function blockItem(block: DashboardBlock): BoardItem {
  return { uid: `bloc-${block.key}`, id: null, kind: "Bloc", title: null, settings: { block: block.key }, size: block.size };
}

/**
 * The board as saved, or the default one: the dashboard's own sections in their order, then
 * the person's widgets. A section added to the dashboard after somebody arranged theirs lands
 * at the end rather than being lost.
 */
function boardFrom(widgets: DashboardWidget[], blocks: DashboardBlock[]): BoardItem[] {
  const saved: BoardItem[] = widgets.map((w) => ({
    uid: w.id,
    id: w.id,
    kind: w.kind,
    title: w.title,
    settings: w.settings ?? {},
    size: w.size,
  }));
  const placed = new Set(saved.filter((item) => item.kind === "Bloc").map((item) => item.settings.block));
  if (placed.size === 0) return [...blocks.map(blockItem), ...saved];
  return [...saved, ...blocks.filter((block) => !placed.has(block.key)).map(blockItem)];
}

/**
 * The dashboard as a board of widgets: its own sections and the ones a person adds — figures,
 * charts, tables, a picture, a note, links. Saved to their account, per space.
 *
 * Arranged in an edit mode the page turns on (`editing`): everything is moved, resized, removed
 * or added on a draft, and saved in one press, so a half-arranged board is never what is kept.
 */
export function CustomWidgets({
  metrics,
  series,
  tables = [],
  blocks = [],
  suggestedLinks = [],
  editing,
  onEditingChange,
}: {
  metrics: WidgetMetric[];
  series: WidgetSeries[];
  /** Lists a « Tableau » widget can show. */
  tables?: TableSource[];
  /** The dashboard's own sections, which make up the board until somebody arranges it. */
  blocks?: DashboardBlock[];
  /** Screens offered in the links widget. */
  suggestedLinks?: WidgetLink[];
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  const { data, isLoading } = useDashboardWidgetsQuery();
  const saveBoard = useSaveDashboardDisposition();
  const [draft, setDraft] = useState<BoardItem[] | null>(null);
  const [dialog, setDialog] = useState<{ item?: BoardItem } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  // Back to the page's own sections: saved as an empty board, so the defaults keep following the page.
  const [reset, setReset] = useState(false);

  const saved = boardFrom(data ?? [], blocks);
  const board = editing ? (draft ?? saved) : saved;
  const known = new Set(blocks.map((block) => block.key));
  const visible = board.filter(
    (item) => item.kind !== "Bloc" || (!item.settings.hidden && known.has(item.settings.block ?? "")),
  );
  const hiddenBlocks = blocks.filter((block) =>
    board.some((item) => item.kind === "Bloc" && item.settings.block === block.key && item.settings.hidden),
  );

  const update = (change: (items: BoardItem[]) => BoardItem[]) => {
    setReset(false);
    setDraft(change(draft ?? saved));
  };

  function resetToDefault() {
    setDraft(blocks.map(blockItem));
    setReset(true);
    toast.info("Disposition par défaut. Appuyez sur « Terminer » pour la garder, ou « Annuler ».");
  }

  function move(uid: string, toUid: string) {
    if (uid === toUid) return;
    update((items) => {
      const from = items.findIndex((item) => item.uid === uid);
      const to = items.findIndex((item) => item.uid === toUid);
      if (from < 0 || to < 0) return items;
      const next = [...items];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  function step(uid: string, by: number) {
    const at = visible.findIndex((item) => item.uid === uid);
    const target = visible[at + by];
    if (target) move(uid, target.uid);
  }

  function resize(uid: string, by: number) {
    update((items) =>
      items.map((item) => {
        if (item.uid !== uid) return item;
        const at = SIZE_ORDER.indexOf(item.size);
        const size = SIZE_ORDER[Math.min(SIZE_ORDER.length - 1, Math.max(0, at + by))];
        return { ...item, size };
      }),
    );
  }

  function removeItem(item: BoardItem) {
    // A section is hidden rather than dropped, so it can be put back and is not taken for a
    // board never arranged.
    update((items) =>
      item.kind === "Bloc"
        ? items.map((x) => (x.uid === item.uid ? { ...x, settings: { ...x.settings, hidden: true } } : x))
        : items.filter((x) => x.uid !== item.uid),
    );
  }

  function restore(block: DashboardBlock) {
    update((items) =>
      items.map((x) =>
        x.kind === "Bloc" && x.settings.block === block.key ? { ...x, settings: { block: block.key } } : x,
      ),
    );
  }

  function put(values: WidgetValues, uid?: string) {
    update((items) =>
      uid
        ? items.map((x) => (x.uid === uid ? { ...x, ...values } : x))
        : [...items, { ...values, uid: `nouveau-${crypto.randomUUID()}`, id: null }],
    );
  }

  function stop() {
    setDraft(null);
    setReset(false);
    setDialog(null);
    onEditingChange(false);
  }

  async function finish() {
    if (!draft) {
      stop();
      return;
    }
    try {
      await saveBoard.mutateAsync(
        reset ? [] : draft.map(({ id, kind, title, settings, size }) => ({ id, kind, title, settings, size })),
      );
      toast.success("Tableau de bord enregistré.");
      stop();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer le tableau de bord.");
    }
  }

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  return (
    <section aria-label="Tableau de bord" className="space-y-4">
      {editing && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/40 bg-background/95 p-3 shadow-sm backdrop-blur">
          <p className="text-sm text-muted-foreground">
            Glissez les widgets pour les déplacer, agrandissez-les ou réduisez-les, retirez ceux
            dont vous n&apos;avez pas besoin.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setDialog({})}>
              <Plus />
              Ajouter un widget
            </Button>
            <Button size="sm" variant="outline" onClick={resetToDefault} disabled={saveBoard.isPending}>
              <RotateCcw />
              Par défaut
            </Button>
            <Button size="sm" variant="ghost" onClick={stop} disabled={saveBoard.isPending}>
              Annuler
            </Button>
            <Button size="sm" onClick={() => void finish()} disabled={saveBoard.isPending}>
              {saveBoard.isPending ? <Spinner /> : <Check />}
              Terminer
            </Button>
          </div>
          {hiddenBlocks.length > 0 && (
            <div className="flex w-full flex-wrap items-center gap-2 border-t border-border pt-2 text-sm">
              <span className="text-muted-foreground">Sections retirées :</span>
              {hiddenBlocks.map((block) => (
                <Button key={block.key} size="sm" variant="secondary" onClick={() => restore(block)}>
                  <Undo2 />
                  {block.label}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}

      {visible.length === 0 ? (
        <button
          type="button"
          onClick={() => {
            onEditingChange(true);
            setDialog({});
          }}
          className="flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/40"
        >
          <Plus className="size-5" />
          <span className="font-medium text-foreground">Composez votre tableau de bord</span>
          <span>Un chiffre, un graphique, un tableau, une image, une note ou vos liens rapides.</span>
        </button>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {visible.map((item, index) => {
            const size = SIZE_ORDER.indexOf(item.size);
            const label =
              item.title ||
              blocks.find((b) => b.key === item.settings.block)?.label ||
              metrics.find((m) => m.key === item.settings.metric)?.label ||
              series.find((m) => m.key === item.settings.series)?.label ||
              tables.find((t) => t.key === item.settings.table)?.label ||
              KINDS.find((k) => k.value === item.kind)?.label ||
              item.kind;
            return (
              <div
                key={item.uid}
                className={cn(
                  "@container relative min-w-0",
                  SPAN[item.size],
                  editing && "rounded-xl border border-dashed border-primary/40 p-2",
                  dragging === item.uid && "opacity-50",
                )}
                draggable={editing}
                onDragStart={(event) => {
                  setDragging(item.uid);
                  event.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(event) => {
                  if (!editing || !dragging) return;
                  event.preventDefault();
                  move(dragging, item.uid);
                }}
                onDragEnd={() => setDragging(null)}
                onDrop={(event) => event.preventDefault()}
              >
                {editing && (
                  <div className="mb-2 flex cursor-grab items-center gap-0.5 rounded-lg border border-border bg-muted/60 p-0.5">
                    <GripVertical className="mx-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">{label}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Avancer ${label}`} disabled={index === 0} onClick={() => step(item.uid, -1)}>
                      <ArrowLeft />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Reculer ${label}`}
                      disabled={index === visible.length - 1}
                      onClick={() => step(item.uid, 1)}
                    >
                      <ArrowRight />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Réduire ${label}`} disabled={size === 0} onClick={() => resize(item.uid, -1)}>
                      <Minus />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Agrandir ${label}`}
                      disabled={size === SIZE_ORDER.length - 1}
                      onClick={() => resize(item.uid, 1)}
                    >
                      <Plus />
                    </Button>
                    {item.kind !== "Bloc" && (
                      <Button variant="ghost" size="icon-sm" aria-label={`Modifier ${label}`} onClick={() => setDialog({ item })}>
                        <Pencil />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon-sm" aria-label={`Retirer ${label}`} onClick={() => removeItem(item)}>
                      <Trash2 />
                    </Button>
                  </div>
                )}
                <div className={cn(editing ? "pointer-events-none h-[calc(100%-2.5rem)] select-none" : "h-full")}>
                  <WidgetCard item={item} metrics={metrics} series={series} tables={tables} blocks={blocks} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <WidgetDialog
        open={dialog !== null}
        item={dialog?.item}
        onOpenChange={(open) => !open && setDialog(null)}
        onSave={(values) => {
          put(values, dialog?.item?.uid);
          setDialog(null);
        }}
        metrics={metrics}
        series={series}
        tables={tables}
        suggestedLinks={suggestedLinks}
      />
    </section>
  );
}

/** A « Tableau » widget: the first rows of one of the lists, in the columns picked. */
function TableWidget({ item, tables }: { item: BoardItem; tables: TableSource[] }) {
  const router = useRouter();
  const s = item.settings;
  const source = tables.find((table) => table.key === s.table);
  const rows = s.rows ?? 5;
  const { data, isLoading, isError } = useQuery({
    queryKey: ["widget-tableau", source?.key, rows],
    queryFn: () => api.get<unknown>(source!.path(rows)),
    enabled: Boolean(source),
  });

  const columns = source
    ? source.columns.filter((column) => (s.columns?.length ? s.columns : source.defaults).includes(column.key))
    : [];
  const list = source && data ? source.rows(data).slice(0, rows) : [];

  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-1">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {item.title || source?.label || "Tableau"}
        </CardTitle>
        {source && (
          <Link href={source.href} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            Tout voir
            <ArrowRight className="size-3" />
          </Link>
        )}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {!source ? (
          <p className="text-sm text-muted-foreground">Ce tableau n&apos;est plus offert ici.</p>
        ) : isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : isError ? (
          <p className="text-sm text-muted-foreground">Cette liste n&apos;a pas pu être chargée.</p>
        ) : list.length === 0 ? (
          <p className="text-sm text-muted-foreground">Rien à afficher pour l&apos;instant.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead key={column.key} className={column.align === "right" ? "text-right" : undefined}>
                    {column.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((row, index) => {
                const href = source.rowHref?.(row);
                return (
                  <TableRow
                    key={index}
                    className={href ? "cursor-pointer" : undefined}
                    onClick={href ? () => router.push(href) : undefined}
                  >
                    {columns.map((column) => (
                      <TableCell
                        key={column.key}
                        className={cn("max-w-56 truncate", column.align === "right" && "text-right tabular-nums")}
                      >
                        {column.value(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function WidgetCard({
  item,
  metrics,
  series,
  tables,
  blocks,
}: {
  item: BoardItem;
  metrics: WidgetMetric[];
  series: WidgetSeries[];
  tables: TableSource[];
  blocks: DashboardBlock[];
}) {
  const widget = item;
  if (item.kind === "Bloc") {
    const block = blocks.find((b) => b.key === item.settings.block);
    return block ? <>{block.render()}</> : null;
  }
  if (item.kind === "Tableau") return <TableWidget item={item} tables={tables} />;

  const s = widget.settings ?? {};

  if (widget.kind === "Statistique") {
    const metric = metrics.find((item) => item.key === s.metric);
    const body = (
      <Card className="h-full">
        <CardHeader className="pb-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {widget.title || metric?.label || "Statistique"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {metric ? (
            metric.value == null ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <p className="text-2xl font-semibold tabular-nums text-foreground">{formatValue(metric.value, metric.format)}</p>
            )
          ) : (
            <p className="text-sm text-muted-foreground">Ce chiffre n&apos;est plus offert ici.</p>
          )}
        </CardContent>
      </Card>
    );
    return metric?.href ? (
      <Link href={metric.href} className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {body}
      </Link>
    ) : (
      body
    );
  }

  if (widget.kind === "Graphique") {
    const data = series.find((item) => item.key === s.series);
    const months = s.months ?? 12;
    return (
      <Card className="h-full">
        <CardHeader className="pb-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {widget.title || data?.label || "Graphique"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data ? (
            <MonthChart points={data.points.slice(-months)} format={data.format} kind={s.chart ?? "barres"} />
          ) : (
            <p className="text-sm text-muted-foreground">Ce graphique n&apos;est plus offert ici.</p>
          )}
        </CardContent>
      </Card>
    );
  }

  if (widget.kind === "Image") return <ImageWidget widget={widget} />;

  if (widget.kind === "Note") {
    return (
      <Card className="h-full">
        {widget.title && (
          <CardHeader className="pb-1">
            <CardTitle className="text-sm font-medium text-foreground">{widget.title}</CardTitle>
          </CardHeader>
        )}
        <CardContent className={widget.title ? undefined : "pt-4"}>
          <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">{s.text || "Note vide."}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="h-full">
      <CardHeader className="pb-1">
        <CardTitle className="text-sm font-medium text-muted-foreground">{widget.title || "Liens rapides"}</CardTitle>
      </CardHeader>
      <CardContent>
        {(s.links ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun lien.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {(s.links ?? []).map((link, index) => (
              <li key={`${link.href}-${index}`}>
                <Link
                  href={link.href}
                  target={link.href.startsWith("http") ? "_blank" : undefined}
                  rel={link.href.startsWith("http") ? "noreferrer" : undefined}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-sm text-foreground hover:bg-muted/50"
                >
                  <Link2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ImageWidget({ widget }: { widget: WidgetValues }) {
  const s = widget.settings ?? {};
  const { data: url, isLoading } = useMediaUrl(s.mediaAssetId);
  const picture = (
    <Card className="h-full overflow-hidden p-0">
      {isLoading ? (
        <Skeleton className="aspect-video w-full rounded-none" />
      ) : url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed link from storage
        <img src={url} alt={s.caption ?? widget.title ?? ""} className="aspect-video w-full object-cover" />
      ) : (
        <div className="flex aspect-video items-center justify-center bg-muted text-muted-foreground">
          <ImageIcon className="size-8" aria-hidden="true" />
        </div>
      )}
      {(widget.title || s.caption) && (
        <div className="px-4 pb-4">
          {widget.title && <p className="text-sm font-medium text-foreground">{widget.title}</p>}
          {s.caption && <p className="text-sm text-muted-foreground">{s.caption}</p>}
        </div>
      )}
    </Card>
  );
  return s.href ? (
    <Link
      href={s.href}
      target={s.href.startsWith("http") ? "_blank" : undefined}
      rel={s.href.startsWith("http") ? "noreferrer" : undefined}
      className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {picture}
    </Link>
  ) : (
    picture
  );
}

/**
 * One series by month: bars or a line, a single hue, the baseline and the month initials, and
 * the exact figure of the month under the pointer.
 */
function MonthChart({
  points,
  format,
  kind,
}: {
  points: { label: string; value: number }[];
  format: WidgetSeries["format"];
  kind: "barres" | "ligne";
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length === 0) return <p className="text-sm text-muted-foreground">Aucune donnée.</p>;

  const width = 320;
  const height = 120;
  const top = 6;
  const max = Math.max(1, ...points.map((point) => point.value));
  const step = width / points.length;
  const y = (value: number) => top + (height - top) * (1 - Math.max(0, value) / max);
  const shown = hover ?? points.length - 1;
  const showLabel = (index: number) => points.length <= 6 || index % 2 === points.length % 2 || index === points.length - 1;

  return (
    <div>
      <p className="mb-2 text-sm text-muted-foreground">
        <span className="font-semibold tabular-nums text-foreground">{formatValue(points[shown].value, format)}</span>{" "}
        en {points[shown].label}
      </p>
      {/* A fixed height whatever the width: the drawing stretches sideways, the text does not. */}
      <div className="relative h-32" onPointerLeave={() => setHover(null)}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
          role="img"
          aria-label={points.map((point) => `${point.label} : ${formatValue(point.value, format)}`).join(", ")}
        >
          <line x1={0} x2={width} y1={height} y2={height} className="stroke-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {kind === "barres" ? (
            points.map((point, index) => {
              const barWidth = Math.max(2, step * 0.6);
              const x = index * step + (step - barWidth) / 2;
              const barTop = y(point.value);
              return height - barTop <= 0 ? null : (
                <rect
                  key={index}
                  x={x}
                  y={barTop}
                  width={barWidth}
                  height={height - barTop}
                  className={cn("fill-primary transition-opacity", hover !== null && hover !== index && "opacity-50")}
                />
              );
            })
          ) : (
            <polyline
              fill="none"
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              className="stroke-primary"
              points={points.map((point, index) => `${index * step + step / 2},${y(point.value)}`).join(" ")}
            />
          )}
        </svg>
        {kind === "ligne" && (
          <span
            aria-hidden
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-card"
            style={{ left: `${((shown + 0.5) / points.length) * 100}%`, top: `${(y(points[shown].value) / height) * 100}%` }}
          />
        )}
        {/* Hit targets the full height of each month, wider than any bar. */}
        <div className="absolute inset-0 flex">
          {points.map((point, index) => (
            <div key={index} className="h-full flex-1" onPointerEnter={() => setHover(index)} title={`${point.label} : ${formatValue(point.value, format)}`} />
          ))}
        </div>
      </div>
      <div className="mt-1 flex">
        {points.map((point, index) => (
          <span key={index} className="flex-1 truncate text-center text-[11px] text-muted-foreground">
            {showLabel(index) ? point.label.split(" ")[0] : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function WidgetDialog({
  open,
  item,
  onOpenChange,
  onSave,
  metrics,
  series,
  tables,
  suggestedLinks,
}: {
  open: boolean;
  item?: BoardItem;
  onOpenChange: (open: boolean) => void;
  onSave: (values: WidgetValues) => void;
  metrics: WidgetMetric[];
  series: WidgetSeries[];
  tables: TableSource[];
  suggestedLinks: WidgetLink[];
}) {
  // Keyed so each opening starts from the widget (or blank) rather than the last one edited.
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-xl">
        {open && (
          <WidgetForm
            key={item?.uid ?? "nouveau"}
            widget={item}
            onSave={onSave}
            metrics={metrics}
            series={series}
            tables={tables}
            suggestedLinks={suggestedLinks}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function WidgetForm({
  widget,
  onSave,
  metrics,
  series,
  tables,
  suggestedLinks,
}: {
  widget?: WidgetValues;
  onSave: (values: WidgetValues) => void;
  metrics: WidgetMetric[];
  series: WidgetSeries[];
  tables: TableSource[];
  suggestedLinks: WidgetLink[];
}) {
  const upload = useUploadMedia();
  const file = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<WidgetKind>(widget?.kind ?? "Statistique");
  const [title, setTitle] = useState(widget?.title ?? "");
  const [size, setSize] = useState<WidgetSize>(widget?.size ?? (widget ? "Moyen" : "Petit"));
  const [settings, setSettings] = useState<WidgetSettings>(widget?.settings ?? {});
  const [error, setError] = useState<string | null>(null);
  const { data: imageUrl } = useMediaUrl(kind === "Image" ? settings.mediaAssetId : null);

  const change = (patch: Partial<WidgetSettings>) => setSettings((current) => ({ ...current, ...patch }));
  const links = settings.links ?? [];

  function problem() {
    if (kind === "Statistique" && !settings.metric) return "Choisissez le chiffre à afficher.";
    if (kind === "Graphique" && !settings.series) return "Choisissez ce que le graphique montre.";
    if (kind === "Image" && !settings.mediaAssetId) return "Ajoutez une image.";
    if (kind === "Note" && !settings.text?.trim()) return "Écrivez la note.";
    if (kind === "Tableau" && !settings.table) return "Choisissez la liste à afficher.";
    if (kind === "Liens" && links.filter((link) => link.label.trim() && link.href.trim()).length === 0)
      return "Ajoutez au moins un lien.";
    return null;
  }

  function submit() {
    const issue = problem();
    if (issue) {
      setError(issue);
      return;
    }
    setError(null);
    // Only what the chosen kind uses is kept.
    const kept: WidgetSettings =
      kind === "Statistique"
        ? { metric: settings.metric }
        : kind === "Graphique"
          ? { series: settings.series, chart: settings.chart ?? "barres", months: settings.months ?? 12 }
          : kind === "Image"
            ? { mediaAssetId: settings.mediaAssetId, caption: settings.caption?.trim() || undefined, href: settings.href?.trim() || undefined }
            : kind === "Note"
              ? { text: settings.text?.trim() }
              : kind === "Tableau"
                ? { table: settings.table, rows: settings.rows ?? 5, columns: settings.columns?.length ? settings.columns : undefined }
                : { links: links.filter((link) => link.label.trim() && link.href.trim()).map((link) => ({ label: link.label.trim(), href: link.href.trim() })) };
    onSave({ kind, title: title.trim() || null, settings: kept, size });
  }

  async function onFile(picked: File | undefined) {
    if (!picked) return;
    if (!picked.type.startsWith("image/")) {
      setError("Choisissez une image (JPG, PNG ou WebP).");
      return;
    }
    try {
      const asset = await upload.mutateAsync(picked);
      change({ mediaAssetId: asset.id });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Impossible de téléverser cette image.");
    } finally {
      if (file.current) file.current.value = "";
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{widget ? "Modifier le widget" : "Ajouter un widget"}</DialogTitle>
        <DialogDescription>Il n&apos;apparaît que sur votre tableau de bord.</DialogDescription>
      </DialogHeader>
      <div className="-mx-4 flex-1 overflow-y-auto px-4">
        <FieldGroup>
          <Field>
            <FieldLabel>Type</FieldLabel>
            <div role="radiogroup" aria-label="Type de widget" className="grid gap-2 sm:grid-cols-2">
              {KINDS.map((option) => {
                const Icon = option.icon;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={kind === option.value}
                    onClick={() => setKind(option.value)}
                    className={cn(
                      "flex items-start gap-2 rounded-lg border p-3 text-left text-sm transition-colors",
                      kind === option.value ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40",
                    )}
                  >
                    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span>
                      <span className="block font-medium text-foreground">{option.label}</span>
                      <span className="text-muted-foreground">{option.text}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Field>

          {kind === "Statistique" && (
            <Field>
              <FieldLabel htmlFor="widget-metric">
                Chiffre
                <RequiredMark />
              </FieldLabel>
              <Select value={settings.metric ?? ""} onValueChange={(value) => change({ metric: value ?? undefined })}>
                <SelectTrigger id="widget-metric" className="w-full">
                  <SelectValue placeholder="Choisir un chiffre">
                    {(value: string) => metrics.find((item) => item.key === value)?.label ?? "Choisir un chiffre"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {metrics.map((metric) => (
                    <SelectItem key={metric.key} value={metric.key}>
                      {metric.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          {kind === "Graphique" && (
            <>
              <Field>
                <FieldLabel htmlFor="widget-series">
                  Données
                  <RequiredMark />
                </FieldLabel>
                <Select value={settings.series ?? ""} onValueChange={(value) => change({ series: value ?? undefined })}>
                  <SelectTrigger id="widget-series" className="w-full">
                    <SelectValue placeholder="Choisir les données">
                      {(value: string) => series.find((item) => item.key === value)?.label ?? "Choisir les données"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {series.map((item) => (
                      <SelectItem key={item.key} value={item.key}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>Forme</FieldLabel>
                  <Choice
                    value={settings.chart ?? "barres"}
                    options={[
                      { value: "barres", label: "Barres" },
                      { value: "ligne", label: "Ligne" },
                    ]}
                    onChange={(value) => change({ chart: value as "barres" | "ligne" })}
                  />
                </Field>
                <Field>
                  <FieldLabel>Période</FieldLabel>
                  <Choice
                    value={String(settings.months ?? 12)}
                    options={[
                      { value: "6", label: "6 mois" },
                      { value: "12", label: "12 mois" },
                    ]}
                    onChange={(value) => change({ months: Number(value) })}
                  />
                </Field>
              </div>
            </>
          )}

          {kind === "Image" && (
            <>
              <Field>
                <FieldLabel>
                  Image
                  <RequiredMark />
                </FieldLabel>
                <div className="overflow-hidden rounded-lg border border-border">
                  {imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a signed link from storage
                    <img src={imageUrl} alt="" className="aspect-video w-full object-cover" />
                  ) : (
                    <div className="flex aspect-video items-center justify-center bg-muted text-muted-foreground">
                      <ImageIcon className="size-8" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <input
                  ref={file}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(event) => void onFile(event.target.files?.[0])}
                />
                <Button type="button" variant="outline" disabled={upload.isPending} onClick={() => file.current?.click()}>
                  {upload.isPending ? <Spinner /> : <ImagePlus />}
                  {settings.mediaAssetId ? "Remplacer l'image" : "Téléverser une image"}
                </Button>
              </Field>
              <Field>
                <FieldLabel htmlFor="widget-caption">Légende</FieldLabel>
                <Input id="widget-caption" value={settings.caption ?? ""} onChange={(event) => change({ caption: event.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="widget-href">Lien à l&apos;ouverture</FieldLabel>
                <Input
                  id="widget-href"
                  value={settings.href ?? ""}
                  onChange={(event) => change({ href: event.target.value })}
                  placeholder={ex("/projets ou https://…")}
                />
                <FieldDescription>Facultatif. Un clic sur l&apos;image ouvre cette page.</FieldDescription>
              </Field>
            </>
          )}

          {kind === "Tableau" && (
            <>
              <Field>
                <FieldLabel htmlFor="widget-table">
                  Liste
                  <RequiredMark />
                </FieldLabel>
                <Select
                  value={settings.table ?? ""}
                  onValueChange={(value) => change({ table: value ?? undefined, columns: undefined })}
                >
                  <SelectTrigger id="widget-table" className="w-full">
                    <SelectValue placeholder="Choisir une liste">
                      {(value: string) => tables.find((item) => item.key === value)?.label ?? "Choisir une liste"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {tables.map((table) => (
                      <SelectItem key={table.key} value={table.key}>
                        {table.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Nombre de lignes</FieldLabel>
                <Choice
                  value={String(settings.rows ?? 5)}
                  options={ROW_CHOICES}
                  onChange={(value) => change({ rows: Number(value) })}
                />
              </Field>
              {(() => {
                const table = tables.find((item) => item.key === settings.table);
                if (!table) return null;
                const chosen = settings.columns?.length ? settings.columns : table.defaults;
                return (
                  <Field>
                    <FieldLabel>Colonnes</FieldLabel>
                    <div className="flex flex-wrap gap-2">
                      {table.columns.map((column) => {
                        const on = chosen.includes(column.key);
                        return (
                          <button
                            key={column.key}
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            onClick={() => {
                              const next = on ? chosen.filter((key) => key !== column.key) : [...chosen, column.key];
                              // Kept in the list's own order, whatever order they were ticked in.
                              change({ columns: table.columns.map((c) => c.key).filter((key) => next.includes(key)) });
                            }}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                              on ? "border-primary bg-primary/5 text-foreground" : "border-border text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {on && <Check className="size-3.5" />}
                            {column.label}
                          </button>
                        );
                      })}
                    </div>
                    <FieldDescription>Au moins une colonne ; les choix par défaut si aucune.</FieldDescription>
                  </Field>
                );
              })()}
            </>
          )}

          {kind === "Note" && (
            <Field>
              <FieldLabel htmlFor="widget-text">
                Note
                <RequiredMark />
              </FieldLabel>
              <Textarea
                id="widget-text"
                rows={6}
                maxLength={4000}
                value={settings.text ?? ""}
                onChange={(event) => change({ text: event.target.value })}
                placeholder={ex("Appeler le fournisseur de bardeaux lundi.")}
              />
            </Field>
          )}

          {kind === "Liens" && (
            <Field>
              <FieldLabel>
                Liens
                <RequiredMark />
              </FieldLabel>
              <ul className="space-y-2">
                {links.map((link, index) => (
                  <li key={index} className="flex gap-2">
                    <Input
                      aria-label={`Nom du lien ${index + 1}`}
                      value={link.label}
                      placeholder="Nom"
                      onChange={(event) =>
                        change({ links: links.map((item, at) => (at === index ? { ...item, label: event.target.value } : item)) })
                      }
                    />
                    <Input
                      aria-label={`Adresse du lien ${index + 1}`}
                      value={link.href}
                      placeholder="/factures"
                      onChange={(event) =>
                        change({ links: links.map((item, at) => (at === index ? { ...item, href: event.target.value } : item)) })
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Retirer le lien ${index + 1}`}
                      onClick={() => change({ links: links.filter((_, at) => at !== index) })}
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                disabled={links.length >= 12}
                onClick={() => change({ links: [...links, { label: "", href: "" }] })}
              >
                <Plus />
                Ajouter un lien
              </Button>
              {suggestedLinks.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {suggestedLinks
                    .filter((suggestion) => !links.some((link) => link.href === suggestion.href))
                    .map((suggestion) => (
                      <button
                        key={suggestion.href}
                        type="button"
                        disabled={links.length >= 12}
                        onClick={() => change({ links: [...links, suggestion] })}
                        className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        + {suggestion.label}
                      </button>
                    ))}
                </div>
              )}
            </Field>
          )}

          <Field>
            <FieldLabel htmlFor="widget-title">Titre</FieldLabel>
            <Input id="widget-title" maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} />
            <FieldDescription>Facultatif. Sans titre, le widget prend le nom de ce qu&apos;il montre.</FieldDescription>
          </Field>

          <Field>
            <FieldLabel>Taille</FieldLabel>
            <Choice value={size} options={SIZES} onChange={(value) => setSize(value as WidgetSize)} />
          </Field>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </FieldGroup>
      </div>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Annuler</DialogClose>
        <Button onClick={submit} disabled={upload.isPending}>
          {widget ? "Appliquer" : "Ajouter le widget"}
        </Button>
      </DialogFooter>
    </>
  );
}

function Choice({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div role="radiogroup" className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg border border-border p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-md px-2 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === option.value ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
