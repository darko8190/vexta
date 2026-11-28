"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, LayoutGrid, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { TileGrid } from "@/components/layout/tile-grid";
import { Badge } from "@/components/ui/badge";
import { ReorderViewsDialog } from "@/components/layout/reorder-views-dialog";
import { applyOrder, useViewOrder } from "@/hooks/use-view-order";
import { subTabKey, useHiddenNavigation } from "@/hooks/use-hidden-navigation";
import { cn } from "@/lib/utils";

const COLLAPSED_KEY = "vx-section-icons-collapsed";
const collapsedListeners = new Set<() => void>();

function subscribeCollapsed(listener: () => void) {
  collapsedListeners.add(listener);
  return () => {
    collapsedListeners.delete(listener);
  };
}

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsed(value: boolean) {
  try {
    window.localStorage.setItem(COLLAPSED_KEY, value ? "1" : "0");
  } catch {
    // Storage blocked: nothing to remember it in.
  }
  collapsedListeners.forEach((listener) => listener());
}

// The screen the phone menu just opened, so its sections greet the person as tiles instead of
// dropping them on whichever one comes first. Consumed by the SectionNav of that path only.
let pendingTiles: string | null = null;
const tilesListeners = new Set<(path: string) => void>();

/** Called by the phone menu when a destination is picked: open its sections as tiles. */
export function requestSectionTiles(path: string) {
  pendingTiles = path;
  // The screen already open does not remount, so it is told directly.
  tilesListeners.forEach((listener) => listener(path));
}

function takeSectionTiles(path: string) {
  if (pendingTiles !== path) return false;
  pendingTiles = null;
  return true;
}

function isPhone() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
}

/** How much of something is set up: 1 of 2 parts, 3 of 3. */
export interface SetupProgress {
  done: number;
  total: number;
}

export interface NavSection {
  key: string;
  label: string;
  /** The badge. Omitted for a section that is one thing rather than a list of them. */
  count?: number;
  /**
   * How much of the section is set up, for screens of settings: « 1/2 » in amber while parts
   * remain, green once they are all done. Omitted where the question does not apply.
   */
  status?: SetupProgress;
  /**
   * Things in the section that need the office's attention — a line added without a price.
   * A red dot, closed or open, until there are none.
   */
  alert?: number;
  /** What the red dot means, for the tooltip and a screen reader. */
  alertLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
}

/** « 1/2 », coloured by whether everything is done, with the words for a screen reader. */
export function SetupFraction({ progress, className }: { progress: SetupProgress; className?: string }) {
  const complete = progress.done >= progress.total;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums",
        complete
          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
          : "bg-amber-500/15 text-amber-700 dark:text-amber-400",
        className,
      )}
    >
      <span aria-hidden>
        {progress.done}/{progress.total}
      </span>
      <span className="sr-only">
        {progress.done} sur {progress.total} configuré{progress.done > 1 ? "s" : ""}
      </span>
    </span>
  );
}

/**
 * The navigation inside a screen: a narrow rail of icons on the left from md up. On a phone, a
 * row of the sections' icons, wrapping onto more lines rather than scrolling, led by a grid
 * button that opens every section as tiles over the whole screen — the same grid as the main
 * menu, held to reorder. The row can be folded away to save room.
 *
 * The rail behaves like the main menu: icons only, opening over the content when the pointer
 * rests on it, and falling shut again once a section is chosen. The content beside it keeps
 * its width, so nothing moves when the rail opens.
 */
export function SectionNav({
  sections,
  active,
  onSelect,
  label,
}: {
  sections: NavSection[];
  active: string;
  onSelect: (key: string) => void;
  /** What this set of sections belongs to, for anyone listening rather than looking. */
  label: string;
}) {
  // Set when a section is picked with the pointer, so the rail closes over the page just opened
  // even though the pointer is still on it. Cleared when the pointer leaves.
  const [dismissed, setDismissed] = useState(false);
  const [reordering, setReordering] = useState(false);
  const pathname = usePathname();
  // Opened at once when the phone menu brought the person here.
  const [tilesOpen, setTilesOpen] = useState(() => isPhone() && takeSectionTiles(pathname));
  useEffect(() => {
    const listener = (path: string) => {
      if (path === pathname && isPhone() && takeSectionTiles(path)) setTilesOpen(true);
    };
    tilesListeners.add(listener);
    return () => {
      tilesListeners.delete(listener);
    };
  }, [pathname]);
  // Folded away to save room on a phone; remembered for every screen, on this device.
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  function toggleCollapsed() {
    writeCollapsed(!collapsed);
  }
  // The sub-tabs the company hid in Paramètres › Menu. Never all of them: a screen with no tab
  // left would show nothing at all, so then they all stay.
  const hidden = useHiddenNavigation();
  const kept = sections.filter((section) => !hidden.has(subTabKey(label, section.key)));
  const shown = kept.length > 0 ? kept : sections;
  // Each person puts the views in their own order, remembered per screen.
  const { order, save } = useViewOrder(label, sections.map((section) => section.key));
  const ordered = applyOrder(shown, order, (section) => section.key);

  // A screen opened on a hidden sub-tab moves to the first one still shown.
  const activeHidden = !shown.some((section) => section.key === active);
  const firstShown = ordered[0]?.key;
  useEffect(() => {
    if (activeHidden && firstShown) onSelect(firstShown);
  }, [activeHidden, firstShown, onSelect]);

  const current = ordered.find((section) => section.key === active) ?? ordered[0];
  const CurrentIcon = current?.icon;

  // A record's sheet (it has a « Détails ») opens on a phone as a list of its sections, each
  // opening full width with a way back — the shape of a phone's own settings. The list is shown
  // while `summaryFor` is the open section; the page switching section itself (a button inside
  // Détails) therefore shows that section rather than the list.
  const record = sections.some((section) => section.key === "details");
  const [summaryFor, setSummaryFor] = useState<string | null>(active);
  const showSummary = record && summaryFor === active;
  const rootRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  // The phone's back button leaves a section for the list, as the « Sections » button does.
  useEffect(() => {
    if (!record) return;
    const onPop = (event: PopStateEvent) => {
      const state = event.state as { vxSection?: boolean } | null;
      if (!state?.vxSection) setSummaryFor(activeRef.current);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [record]);

  function openFromSummary(key: string) {
    onSelect(key);
    setSummaryFor(null);
    if (isPhone()) {
      window.history.pushState({ vxSection: true }, "", window.location.href);
      requestAnimationFrame(() => rootRef.current?.scrollIntoView({ block: "start" }));
    }
  }

  function backToSummary() {
    const state = window.history.state as { vxSection?: boolean } | null;
    if (state?.vxSection) window.history.back();
    else setSummaryFor(active);
  }

  return (
    <div
      ref={rootRef}
      className="scroll-mt-4 md:w-12 md:shrink-0"
      data-section-nav=""
      data-summary={showSummary ? "open" : undefined}
    >
      {/* Phone, on a record: the list of sections, or the way back to it above the open one. */}
      {record && current && CurrentIcon && (
        <div className="md:hidden">
          {showSummary ? (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {ordered.map((section) => {
                const Icon = section.icon;
                return (
                  <li key={section.key}>
                    <button
                      type="button"
                      onClick={() => openFromSummary(section.key)}
                      className="flex min-h-12 w-full items-center gap-3 px-3 py-2.5 text-left text-sm font-medium text-foreground active:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                    >
                      <Icon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{section.label}</span>
                      {(section.alert ?? 0) > 0 && (
                        <span className="inline-flex size-2 shrink-0 rounded-full bg-destructive" title={section.alertLabel ?? "À vérifier"}>
                          <span className="sr-only">{section.alertLabel ?? "À vérifier"}</span>
                        </span>
                      )}
                      {section.status && <SetupFraction progress={section.status} />}
                      {section.count !== undefined && (
                        <Badge variant="secondary" className="tabular-nums">
                          {section.count}
                        </Badge>
                      )}
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex items-center gap-2 border-b border-border pb-2">
              <Button variant="ghost" size="sm" className="-ml-2" onClick={backToSummary}>
                <ChevronLeft />
                Sections
              </Button>
              <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
                <CurrentIcon className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{current.label}</span>
                {current.count !== undefined && (
                  <Badge variant="secondary" className="tabular-nums">
                    {current.count}
                  </Badge>
                )}
              </span>
            </div>
          )}
        </div>
      )}
      {/* Phone, elsewhere: a row of icons, the first opening every section as tiles. Wraps rather
          than scrolls, and folds away to the grid button and the open section's name. */}
      {!record && current && CurrentIcon && (
        <div className="md:hidden">
          <div className="flex items-start gap-1.5">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTilesOpen(true)}
                aria-haspopup="dialog"
                aria-label="Voir toutes les sections"
                title="Toutes les sections"
                className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <LayoutGrid className="size-4" />
              </button>
              {collapsed ? (
                <span className="flex h-10 min-w-0 items-center gap-2 px-1 text-sm font-medium text-foreground">
                  <CurrentIcon className="size-4 shrink-0" />
                  <span className="truncate">{current.label}</span>
                </span>
              ) : (
                ordered.map((section) => {
                  const Icon = section.icon;
                  const selected = section.key === current.key;
                  return (
                    <button
                      key={section.key}
                      type="button"
                      onClick={() => onSelect(section.key)}
                      aria-label={section.label}
                      aria-current={selected ? "page" : undefined}
                      title={section.label}
                      className={cn(
                        "relative flex size-10 shrink-0 items-center justify-center rounded-lg border focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        selected
                          ? "border-primary bg-sidebar-accent text-sidebar-accent-foreground"
                          : "border-border bg-card text-muted-foreground",
                      )}
                    >
                      <Icon className="size-4" />
                      {(section.alert ?? 0) > 0 ? (
                        <span aria-hidden className="absolute -top-1 -right-1 size-2.5 rounded-full bg-destructive ring-2 ring-background" />
                      ) : section.count !== undefined && section.count > 0 ? (
                        <span
                          aria-hidden
                          className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums ring-2 ring-background"
                        >
                          {section.count > 99 ? "99+" : section.count}
                        </span>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="size-10 shrink-0"
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Afficher les icônes des sections" : "Cacher les icônes des sections"}
              title={collapsed ? "Afficher les icônes" : "Cacher les icônes"}
              onClick={() => toggleCollapsed()}
            >
              {collapsed ? <ChevronDown /> : <ChevronUp />}
            </Button>
          </div>
          {!collapsed && (
            <p className="mt-1.5 flex items-center gap-2 text-sm font-medium text-foreground">
              {current.label}
              {current.count !== undefined && (
                <Badge variant="secondary" className="tabular-nums">
                  {current.count}
                </Badge>
              )}
            </p>
          )}
          <Sheet open={tilesOpen} onOpenChange={setTilesOpen}>
            <SheetContent
              side="left"
              showCloseButton={false}
              className="gap-0 bg-sidebar p-0 data-[side=left]:w-full data-[side=left]:sm:max-w-none"
            >
              <SheetTitle className="sr-only">{label}</SheetTitle>
              <div className="flex h-16 shrink-0 items-center justify-between px-5">
                <span className="text-base font-semibold text-sidebar-foreground">Sections</span>
                <Button variant="ghost" size="icon" aria-label="Fermer" onClick={() => setTilesOpen(false)}>
                  <X />
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-2">
                <TileGrid
                  label={label}
                  orderId={label}
                  tiles={ordered.map((section) => ({
                    key: section.key,
                    label: section.label,
                    icon: section.icon,
                    active: section.key === active,
                    badge: section.count,
                    alert: (section.alert ?? 0) > 0,
                  }))}
                  onPick={(key) => {
                    onSelect(key);
                    setTilesOpen(false);
                  }}
                />
              </div>
            </SheetContent>
          </Sheet>
        </div>
      )}
      <nav
        aria-label={label}
        onPointerLeave={() => setDismissed(false)}
        className={cn(
          "group/secnav",
          // Phone: replaced by the button and its tiles above.
          "hidden md:flex",
          // md and up: a rail of icons that stays put while the section beside it scrolls.
          "md:sticky md:top-0 md:z-20 md:mx-0 md:w-12 md:flex-col md:overflow-hidden md:rounded-xl md:border md:border-transparent md:bg-background md:p-1",
          "md:transition-[width,box-shadow,border-color] md:duration-200 md:ease-out motion-reduce:transition-none",
          !dismissed && [
            "md:hover:w-64 md:hover:border-border md:hover:shadow-xl md:hover:delay-100",
            "md:focus-within:w-64 md:focus-within:border-border md:focus-within:shadow-xl",
          ],
        )}
      >
        {ordered.map((section) => {
          const Icon = section.icon;
          const current = section.key === active;

          return (
            <button
              key={section.key}
              type="button"
              onClick={(event) => {
                onSelect(section.key);
                // A keyboard user keeps the open rail and their place in it.
                if (event.detail === 0) return;
                event.currentTarget.blur();
                setDismissed(true);
              }}
              aria-current={current ? "page" : undefined}
              title={section.label}
              className={cn(
                "flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium md:h-10 md:w-full",
                "transition-colors duration-150 motion-reduce:transition-none",
                "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                current
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
              )}
            >
              <span className="relative flex shrink-0">
                <Icon className="size-4 shrink-0" />
                {/* While the rail is shut, a dot on the icon still says what the label would. */}
                <ClosedMarker section={section} />
              </span>
              <span
                className={cn(
                  "min-w-0 truncate whitespace-nowrap",
                  // Faded rather than clipped mid-letter while the rail is closed.
                  "md:opacity-0 md:transition-opacity md:duration-200 md:group-hover/secnav:opacity-100 md:group-focus-within/secnav:opacity-100",
                )}
              >
                {section.label}
              </span>
              {(section.status || section.count !== undefined || (section.alert ?? 0) > 0) && (
                <span className="ml-auto flex shrink-0 items-center gap-1.5 md:opacity-0 md:group-hover/secnav:opacity-100 md:group-focus-within/secnav:opacity-100">
                  {(section.alert ?? 0) > 0 && (
                    <span
                      className="inline-flex size-2 rounded-full bg-destructive"
                      title={section.alertLabel ?? "À vérifier"}
                    >
                      <span className="sr-only">{section.alertLabel ?? "À vérifier"}</span>
                    </span>
                  )}
                  {section.status && <SetupFraction progress={section.status} />}
                  {section.count !== undefined && (
                    <Badge variant={current ? "default" : "secondary"} className="tabular-nums">
                      {section.count}
                    </Badge>
                  )}
                </span>
              )}
            </button>
          );
        })}
        {sections.length > 2 && (
          <button
            type="button"
            onClick={() => setReordering(true)}
            title="Réorganiser les vues"
            className={cn(
              "flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm text-muted-foreground md:h-9 md:w-full",
              "hover:bg-sidebar-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            )}
          >
            <ArrowUpDown className="size-4 shrink-0 opacity-60" />
            <span className="min-w-0 truncate whitespace-nowrap md:opacity-0 md:transition-opacity md:duration-200 md:group-hover/secnav:opacity-100 md:group-focus-within/secnav:opacity-100">
              Réorganiser
            </span>
          </button>
        )}
      </nav>
      <ReorderViewsDialog
        open={reordering}
        onOpenChange={setReordering}
        items={ordered.map((section) => ({ key: section.key, label: section.label }))}
        onSave={save}
        onReset={() => save(null)}
      />
    </div>
  );
}

/** The dot shown on a closed rail: amber while a setup is incomplete, green once done, a count otherwise. */
function ClosedMarker({ section }: { section: NavSection }) {
  const hidden = "hidden md:flex md:group-hover/secnav:hidden md:group-focus-within/secnav:hidden";
  // Red first: something to fix outranks anything to count.
  if ((section.alert ?? 0) > 0) {
    return (
      <span
        aria-hidden
        className={cn(hidden, "absolute -top-1 -right-1.5 size-2 rounded-full bg-destructive ring-2 ring-background")}
      />
    );
  }
  if (section.status) {
    const complete = section.status.done >= section.status.total;
    return (
      <span
        aria-hidden
        className={cn(
          hidden,
          "absolute -top-1 -right-1.5 size-2 rounded-full ring-2 ring-background",
          complete ? "bg-emerald-500" : "bg-amber-500",
        )}
      />
    );
  }
  // Zero is shown too: an empty section says so rather than looking like one with no count.
  if (section.count !== undefined) {
    return (
      <span
        aria-hidden
        className={cn(
          hidden,
          "absolute -top-2 -right-2.5 min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-4 font-semibold tabular-nums ring-2 ring-background",
          section.count > 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
        )}
      >
        {section.count > 99 ? "99+" : section.count}
      </span>
    );
  }
  return null;
}
