"use client";

import { DynamicIcon, iconNames, type IconName } from "lucide-react/dynamic";
import type { NavItem } from "@/components/layout/nav-config";

type NavIcon = NavItem["icon"];

const cache = new Map<string, NavIcon>();

/**
 * The icon a pinned sub-tab shows in the main menu: its own, loaded by name since a pin is
 * remembered as text. The parent tab's stands in while it loads, and for a pin saved without one.
 * Kept per name and parent so the menu does not remount the icon on every render.
 */
export function pinnedTabIcon(name: string | undefined, parent: NavIcon): NavIcon {
  if (!name || !(iconNames as readonly string[]).includes(name)) return parent;
  const key = `${name}|${parent.displayName ?? ""}`;
  const known = cache.get(key);
  if (known) return known;

  const Parent = parent;
  const Icon = ((props: React.ComponentProps<NavIcon>) => (
    <DynamicIcon {...props} name={name as IconName} fallback={() => <Parent {...props} />} />
  )) as unknown as NavIcon;
  cache.set(key, Icon);
  return Icon;
}
