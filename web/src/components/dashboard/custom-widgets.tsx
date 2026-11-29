"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Hash,
  ImageIcon,
  ImagePlus,
  Link2,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import {
  useDashboardWidgetsQuery,
  useDeleteDashboardWidget,
  useReorderDashboardWidgets,
  useSaveDashboardWidget,
  type DashboardWidget,
  type WidgetKind,
  type WidgetLink,
  type WidgetSettings,
  type WidgetSize,
} from "@/hooks/use-dashboard-widgets";
import { useMediaUrl, useUploadMedia } from "@/hooks/use-media";
import { ApiError } from "@/lib/api";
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
];

const SIZES: { value: WidgetSize; label: string }[] = [
  { value: "Petit", label: "Petit" },
  { value: "Moyen", label: "Moyen" },
  { value: "Grand", label: "Grand" },
];

const SPAN: Record<WidgetSize, string> = {
  Petit: "col-span-1",
  Moyen: "col-span-1 sm:col-span-2",
  Grand: "col-span-1 sm:col-span-2 lg:col-span-4",
};

/**
 * The widgets a person adds to their own dashboard: figures and charts picked from the ones
 * the dashboard knows, a picture, a note, a few links. Saved to their account, per space.
 */
export function CustomWidgets({
  metrics,
  series,
  suggestedLinks = [],
}: {
  metrics: WidgetMetric[];
  series: WidgetSeries[];
  /** Screens offered in the links widget. */
  suggestedLinks?: WidgetLink[];
}) {
  const { data, isLoading } = useDashboardWidgetsQuery();
  const reorder = useReorderDashboardWidgets();
  const remove = useDeleteDashboardWidget();
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<{ widget?: DashboardWidget } | null>(null);
  const [deleting, setDeleting] = useState<DashboardWidget | null>(null);
  const widgets = data ?? [];

  function move(index: number, by: number) {
    const ids = widgets.map((widget) => widget.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + by, 0, id);
    reorder.mutate(ids);
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast.success("Widget retiré.");
      setDeleting(null);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de retirer ce widget.");
    }
  }

  return (
    <section aria-label="Mes widgets" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">Mes widgets</h2>
        <div className="flex gap-2">
          {widgets.length > 0 && (
            <Button variant={editing ? "secondary" : "outline"} size="sm" onClick={() => setEditing((value) => !value)}>
              <Pencil />
              {editing ? "Terminer" : "Modifier"}
            </Button>
          )}
          <Button size="sm" onClick={() => setSheet({})}>
            <Plus />
            Ajouter un widget
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : widgets.length === 0 ? (
        <button
          type="button"
          onClick={() => setSheet({})}
          className="flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/40"
        >
          <Plus className="size-5" />
          <span className="font-medium text-foreground">Composez votre tableau de bord</span>
          <span>Un chiffre, un graphique, une image, une note ou vos liens rapides.</span>
        </button>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {widgets.map((widget, index) => (
            <div key={widget.id} className={cn("relative min-w-0", SPAN[widget.size])}>
              <WidgetCard widget={widget} metrics={metrics} series={series} />
              {editing && (
                <div className="absolute top-2 right-2 flex gap-1 rounded-lg border border-border bg-background/95 p-0.5 shadow-sm">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Avancer"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowLeft />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Reculer"
                    disabled={index === widgets.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowRight />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Modifier le widget" onClick={() => setSheet({ widget })}>
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Retirer le widget" onClick={() => setDeleting(widget)}>
                    <Trash2 />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <WidgetSheet
        open={sheet !== null}
        widget={sheet?.widget}
        onOpenChange={(open) => !open && setSheet(null)}
        metrics={metrics}
        series={series}
        suggestedLinks={suggestedLinks}
      />
      <ConfirmDeleteDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Retirer ce widget ?"
        description={`« ${deleting?.title || deleting?.kind || ""} » disparaît de votre tableau de bord.`}
        onConfirm={() => void confirmDelete()}
        pending={remove.isPending}
      />
    </section>
  );
}

function WidgetCard({
  widget,
  metrics,
  series,
}: {
  widget: DashboardWidget;
  metrics: WidgetMetric[];
  series: WidgetSeries[];
}) {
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

function ImageWidget({ widget }: { widget: DashboardWidget }) {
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

function WidgetSheet({
  open,
  widget,
  onOpenChange,
  metrics,
  series,
  suggestedLinks,
}: {
  open: boolean;
  widget?: DashboardWidget;
  onOpenChange: (open: boolean) => void;
  metrics: WidgetMetric[];
  series: WidgetSeries[];
  suggestedLinks: WidgetLink[];
}) {
  // Keyed so each opening starts from the widget (or blank) rather than the last one edited.
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg">
        {open && (
          <WidgetForm
            key={widget?.id ?? "nouveau"}
            widget={widget}
            onDone={() => onOpenChange(false)}
            metrics={metrics}
            series={series}
            suggestedLinks={suggestedLinks}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function WidgetForm({
  widget,
  onDone,
  metrics,
  series,
  suggestedLinks,
}: {
  widget?: DashboardWidget;
  onDone: () => void;
  metrics: WidgetMetric[];
  series: WidgetSeries[];
  suggestedLinks: WidgetLink[];
}) {
  const save = useSaveDashboardWidget();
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
    if (kind === "Liens" && links.filter((link) => link.label.trim() && link.href.trim()).length === 0)
      return "Ajoutez au moins un lien.";
    return null;
  }

  async function submit() {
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
              : { links: links.filter((link) => link.label.trim() && link.href.trim()).map((link) => ({ label: link.label.trim(), href: link.href.trim() })) };
    try {
      await save.mutateAsync({ id: widget?.id, values: { kind, title: title.trim() || null, settings: kept, size } });
      toast.success(widget ? "Widget enregistré." : "Widget ajouté.");
      onDone();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Impossible d'enregistrer ce widget.");
    }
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
      <SheetHeader>
        <SheetTitle>{widget ? "Modifier le widget" : "Ajouter un widget"}</SheetTitle>
        <SheetDescription>Il n&apos;apparaît que sur votre tableau de bord.</SheetDescription>
      </SheetHeader>
      <div className="flex-1 overflow-y-auto px-4">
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
              <FieldLabel htmlFor="widget-metric">Chiffre</FieldLabel>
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
                <FieldLabel htmlFor="widget-series">Données</FieldLabel>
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
                <FieldLabel>Image</FieldLabel>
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

          {kind === "Note" && (
            <Field>
              <FieldLabel htmlFor="widget-text">Note</FieldLabel>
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
              <FieldLabel>Liens</FieldLabel>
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
      <SheetFooter>
        <Button onClick={() => void submit()} disabled={save.isPending || upload.isPending}>
          {save.isPending && <Spinner />}
          {widget ? "Enregistrer le widget" : "Ajouter le widget"}
        </Button>
        <SheetClose render={<Button variant="outline" />}>Annuler</SheetClose>
      </SheetFooter>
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
