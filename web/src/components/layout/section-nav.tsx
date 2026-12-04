"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ArrowUpDown, ChevronLeft, ChevronRight, LayoutGrid, List, Pin, PinOff } from "lucide-react";
import { toast } from "sonner";
import { lucideIconName, OPEN_SECTION_EVENT, usePinnedTabs } from "@/hooks/use-pinned-tabs";
import { Button } from "@/components/ui/button";
import { TileGrid } from "@/components/layout/tile-grid";
import { Badge } from "@/components/ui/badge";
import { ReorderViewsDialog } from "@/components/layout/reorder-views-dialog";
import { applyOrder, useViewOrder } from "@/hooks/use-view-order";
import { subTabKey, useHiddenNavigation } from "@/hooks/use-hidden-navigation";
import { cn } from "@/lib/utils";
import { isPhoneScreen } from "@/lib/viewport";

// How a screen's list of sections looks on a phone: rows, or tiles like the phone's own apps.
// One choice for every screen, remembered on this device.
const STYLE_KEY = "vx-section-summary-style";
type SummaryStyle = "liste" | "application";
const styleListeners = new Set<() => void>();

function subscribeStyle(listener: () => void) {
  styleListeners.add(listener);
  return () => {
    styleListeners.delete(listener);
  };
}

function readStyle(): SummaryStyle {
  try {
    return window.localStorage.getItem(STYLE_KEY) === "application" ? "application" : "liste";
  } catch {
    return "liste";
  }
}

function writeStyle(value: SummaryStyle) {
  try {
    window.localStorage.setItem(STYLE_KEY, value);
  } catch {
    // Storage blocked: nothing to remember it in.
  }
  styleListeners.forEach((listener) => listener());
}

// The phone menu picking the screen already open: it goes back to its list of sections.
const summaryListeners = new Set<(path: string) => void>();

/** Called by the phone menu when a destination is picked. */
export function requestSectionSummary(path: string) {
  summaryListeners.forEach((listener) => listener(path));
}

const isPhone = isPhoneScreen;

/** Opened on a given section by a link (?section=…): that section, not the list. */
function linkedToSection() {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).has("section");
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
 * The navigation inside a screen: a narrow rail of icons on the left from md up. On a phone, the
 * screen opens on its sections — as rows, or as tiles like the main menu — and a section opens
 * full width under a « ‹ Retour ⊞ » that, like the back button, returns to them.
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
  const style = useSyncExternalStore(subscribeStyle, readStyle, () => "liste" as SummaryStyle);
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

  // On a phone a screen opens on the list of its sections, each opening full width with a way
  // back — the shape of a phone's own settings. The list is shown while `summaryFor` is the open
  // section, so the page switching section itself (a button inside Détails, a count that leads
  // to another section) shows that section rather than the list.
  const [summaryFor, setSummaryFor] = useState<string | null>(() => (linkedToSection() ? null : active));
  const showSummary = summaryFor === active;
  const rootRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const pathname = usePathname();
  const pins = usePinnedTabs();
  // Only a screen of the main menu offers its sub-tabs to pin (/inventaire, /admin/tenants). A
  // record's own tabs (/projets/<id>) belong to that one record, and the menu has no place for it.
  const segments = pathname.split("/").filter(Boolean);
  const canPin = segments.length === 1 || (segments.length === 2 && segments[0] === "admin");

  // A pinned sub-tab in the main menu: ?section= on arrival, or an event when the screen is
  // already open.
  const selectRef = useRef(onSelect);
  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);
  const keys = sections.map((section) => section.key).join("|");
  useEffect(() => {
    const valid = keys.split("|");
    const wanted = new URLSearchParams(window.location.search).get("section");
    if (wanted && valid.includes(wanted) && wanted !== activeRef.current) selectRef.current(wanted);
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ path: string; section: string }>).detail;
      if (detail.path !== pathname || !valid.includes(detail.section)) return;
      selectRef.current(detail.section);
      setSummaryFor(null);
    };
    window.addEventListener(OPEN_SECTION_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SECTION_EVENT, onOpen);
  }, [pathname, keys]);

  // Pins made before they carried an icon pick up their sub-tab's the next time its screen opens.
  const { pins: pinList, setIcon } = pins;
  useEffect(() => {
    for (const section of sections) {
      if (pinList.some((pin) => pin.path === pathname && pin.section === section.key)) {
        setIcon(pathname, section.key, lucideIconName(section.icon));
      }
    }
  });

  function togglePin(section: NavSection) {
    const pinned = pins.isPinned(pathname, section.key);
    pins.toggle({ path: pathname, section: section.key, label: section.label, icon: lucideIconName(section.icon) });
    toast.success(pinned ? `« ${section.label} » retiré du menu.` : `« ${section.label} » ajouté au menu.`);
  }

  useEffect(() => {
    // The phone's back button leaves a section for the list, as the « Retour » button does.
    const onPop = (event: PopStateEvent) => {
      const state = event.state as { vxSection?: boolean } | null;
      if (!state?.vxSection) setSummaryFor(activeRef.current);
    };
    // The menu picking this very screen again.
    const onMenu = (path: string) => {
      if (path === pathname) setSummaryFor(activeRef.current);
    };
    window.addEventListener("popstate", onPop);
    summaryListeners.add(onMenu);
    return () => {
      window.removeEventListener("popstate", onPop);
      summaryListeners.delete(onMenu);
    };
  }, [pathname]);

  function openFromSummary(key: string) {
    onSelect(key);
    setSummaryFor(null);
    if (isPhone()) {
      window.history.pushState({ vxSection: true }, "", window.location.href);
      requestAnimationFrame(() => scrollToTop(rootRef.current));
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
      {/* Phone: the list of sections, or the way back to it above the open one. */}
      {current && CurrentIcon && (
        <div className="md:hidden">
          {showSummary ? (
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-muted-foreground">Sections</span>
                <div className="flex items-center rounded-lg border border-border bg-card p-0.5" role="group" aria-label="Affichage des sections">
                  {(
                    [
                      { value: "liste", label: "En liste", icon: List },
                      { value: "application", label: "En application", icon: LayoutGrid },
                    ] as const
                  ).map((option) => {
                    const Icon = option.icon;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-label={option.label}
                        aria-pressed={style === option.value}
                        title={option.label}
                        onClick={() => writeStyle(option.value)}
                        className={cn(
                          "flex size-8 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                          style === option.value ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground",
                        )}
                      >
                        <Icon className="size-4" />
                      </button>
                    );
                  })}
                </div>
              </div>
              {style === "application" ? (
                <TileGrid
                  label={label}
                  orderId={label}
                  tiles={ordered.map((section) => ({
                    key: section.key,
                    label: section.label,
                    icon: section.icon,
                    active: false,
                    badge: section.count,
                    alert: (section.alert ?? 0) > 0,
                  }))}
                  onPick={(key) => openFromSummary(key)}
                />
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                  {ordered.map((section) => {
                    const Icon = section.icon;
                    return (
                      <li key={section.key} className="flex items-center">
                        <button
                          type="button"
                          onClick={() => openFromSummary(section.key)}
                          className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left text-sm font-medium text-foreground active:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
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
                        {canPin && (
                          <PinButton pinned={pins.isPinned(pathname, section.key)} label={section.label} onToggle={() => togglePin(section)} />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 border-b border-border pb-2">
              {/* « Retour », with the four squares of the section tiles beside it: it says where
                  it goes -- back to the list of sections -- without the word « Sections »,
                  which read as a title rather than as a way out. */}
              <Button
                variant="ghost"
                size="sm"
                className="-ml-2"
                onClick={backToSummary}
                aria-label="Retour aux sections"
              >
                <ChevronLeft />
                Retour
                <LayoutGrid className="text-muted-foreground" aria-hidden />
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

          const pinned = pins.isPinned(pathname, section.key);
          return (
            <div key={section.key} className="group/item relative shrink-0">
            <button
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
                "flex h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium md:h-10 md:w-full md:group-hover/secnav:pr-10 md:group-focus-within/secnav:pr-10",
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
            {canPin && <PinButton
              pinned={pinned}
              label={section.label}
              onToggle={() => togglePin(section)}
              className={cn(
                "absolute top-1/2 right-1 -translate-y-1/2 opacity-0",
                "md:group-hover/secnav:opacity-60 md:group-focus-within/secnav:opacity-60",
                "group-hover/item:opacity-100! focus-visible:opacity-100",
                pinned && "md:group-hover/secnav:opacity-100",
              )}
            />}
            </div>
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

/** Adds a sub-tab to the main menu, or takes it off. */
function PinButton({
  pinned,
  label,
  onToggle,
  className,
}: {
  pinned: boolean;
  label: string;
  onToggle: () => void;
  className?: string;
}) {
  const Icon = pinned ? PinOff : Pin;
  const text = pinned ? `Retirer « ${label} » du menu` : `Épingler « ${label} » au menu`;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      aria-label={text}
      aria-pressed={pinned}
      title={text}
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        pinned && "text-primary",
        className,
      )}
    >
      <Icon className="size-4" />
    </button>
  );
}

/**
 * Brings the section to the top of the area that scrolls, and only that area. Not
 * scrollIntoView: it also scrolls every ancestor it can, the page itself included, even with the
 * page's overflow hidden — on a phone that slid the whole app up under the status bar, out of
 * reach of the top bar, and left a black band at the bottom.
 */
function scrollToTop(element: HTMLElement | null) {
  if (!element) return;
  let container = element.parentElement;
  while (container && !/(auto|scroll)/.test(getComputedStyle(container).overflowY)) {
    container = container.parentElement;
  }
  if (container) {
    container.scrollTop += element.getBoundingClientRect().top - container.getBoundingClientRect().top;
  }
  // And should anything have moved the page already, put it back.
  const page = document.scrollingElement;
  if (page && page.scrollTop !== 0) page.scrollTop = 0;
}
