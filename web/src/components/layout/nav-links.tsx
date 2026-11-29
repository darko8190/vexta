"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";
import type { NavItem } from "@/components/layout/nav-config";
import { TileGrid, type Tile } from "@/components/layout/tile-grid";
import { requestSectionSummary } from "@/components/layout/section-nav";
import { openPinnedInPlace } from "@/hooks/use-pinned-tabs";

export function NavLinks({
  items,
  onNavigate,
  expandOnHover = false,
}: {
  items: NavItem[];
  /**
   * Called when a destination is chosen. It receives the event so the caller can tell a mouse
   * click from Enter on a focused link — the sidebar closes for one and not the other.
   */
  onNavigate?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  /** Rows start icon-width and grow with the sidebar panel around them. */
  expandOnHover?: boolean;
}) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        // A pinned sub-tab is not lit: its screen is, and which section is open is the screen's own.
        const active = !item.href.includes("?") && (pathname === item.href || pathname.startsWith(`${item.href}/`));
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={(event) => {
              if (openPinnedInPlace(item.href, pathname)) event.preventDefault();
              onNavigate?.(event);
            }}
            aria-current={active ? "page" : undefined}
            className={cn(
              // h-10 and px-3 are what hold the icon still. The row is the same height and the
              // icon the same distance from the edge whether the panel is 64 or 256 px wide, so
              // someone who knows where an icon lives can keep clicking it as the menu opens.
              // Without the fixed height, a label's line box makes open rows 4 px taller than
              // closed ones and every icon below the first drifts down.
              "flex h-10 shrink-0 items-center gap-3 overflow-hidden rounded-lg px-3",
              "text-sm font-medium",
              "transition-[width,background-color,color] duration-200 ease-out motion-reduce:transition-none",
              // w-10 leaves exactly the icon between the two paddings; the label is clipped
              // rather than removed, so it is still read out and nothing reflows on open.
              expandOnHover
                ? "w-10 group-hover/sidebar:w-full group-focus-within/sidebar:w-full"
                : "w-full",
              // A sub-tab is only indented once there is room to show the indent. In the
              // 64 px rail it sits under its parent at the same x, because an icon shifted
              // right in a strip that narrow just looks misaligned.
              item.depth
                ? expandOnHover
                  ? "group-hover/sidebar:pl-9 group-focus-within/sidebar:pl-9"
                  : "pl-9"
                : undefined,
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
            )}
          >
            <span className="relative flex shrink-0">
              <Icon className="size-4 shrink-0" />
              {/* On the icon, so the count is there while the rail is closed too. */}
              {(item.badge ?? 0) > 0 && (
                <span
                  aria-hidden
                  className="absolute -top-2 -right-2.5 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 font-semibold tabular-nums text-white ring-2 ring-sidebar"
                >
                  {item.badge! > 99 ? "99+" : item.badge}
                </span>
              )}
            </span>
            <span className="truncate">{item.label}</span>
            {(item.badge ?? 0) > 0 && <span className="sr-only">({item.badge} en attente)</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * The menu on a telephone: the whole screen, the destinations as tiles three to a row, like the
 * applications on the phone itself. A list of rows in a narrow drawer is the desktop rail
 * squeezed down; a grid is what a thumb expects.
 */
export function NavGrid({
  items,
  onNavigate,
}: {
  items: NavItem[];
  onNavigate?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const pathname = usePathname();
  const tiles: Tile[] = items.map((item) => ({
    key: item.href,
    href: item.href,
    label: item.label,
    icon: item.icon,
    active: !item.href.includes("?") && (pathname === item.href || pathname.startsWith(`${item.href}/`)),
    badge: item.badge ? item.badge : undefined,
  }));

  return (
    <TileGrid
      tiles={tiles}
      orderId="menu-mobile"
      label="Menu"
      onPick={(key, event) => {
        // The screen already open goes back to its list of sections; any other opens on it anyway.
        if (openPinnedInPlace(key, pathname)) event?.preventDefault();
        else requestSectionSummary(key);
        onNavigate?.(event as React.MouseEvent<HTMLAnchorElement>);
      }}
    />
  );
}
