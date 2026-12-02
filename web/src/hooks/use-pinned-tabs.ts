"use client";

import { useSyncExternalStore } from "react";

/**
 * Sub-tabs somebody pinned to the main menu, so a section they open every day is one click
 * away instead of two. Remembered on this device, per person's browser: it is their shortcut,
 * not the company's menu.
 */
export interface PinnedTab {
  /** The screen it lives in: /inventaire. */
  path: string;
  /** The section's key on that screen. */
  section: string;
  label: string;
  /** The sub-tab's own Lucide icon, by name (user-search). Pins saved before it fall back to the tab's. */
  icon?: string;
}

/** A Lucide icon's name as its dynamic import knows it: UserSearch → user-search, Building2 → building-2. */
export function lucideIconName(icon: { displayName?: string } | undefined) {
  const name = icon?.displayName;
  if (!name) return undefined;
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([a-zA-Z])(\d)/g, "$1-$2")
    .toLowerCase();
}

const KEY = "vexta.menu-pins";
const EVENT = "vexta-menu-pins";
/** Asks the screen already open to switch to a section (detail: { path, section }). */
export const OPEN_SECTION_EVENT = "vexta:ouvrir-section";

let cachedRaw: string | null | undefined;
let cached: PinnedTab[] = [];

function read(): PinnedTab[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cached = Array.isArray(parsed)
      ? parsed.filter(
          (item): item is PinnedTab =>
            typeof item === "object" &&
            item !== null &&
            typeof (item as PinnedTab).path === "string" &&
            typeof (item as PinnedTab).section === "string" &&
            typeof (item as PinnedTab).label === "string",
        )
      : [];
  } catch {
    cached = [];
  }
  return cached;
}

function write(pins: PinnedTab[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(pins));
  } catch {
    // Storage blocked: the pin lasts as long as the page.
    cachedRaw = JSON.stringify(pins);
    cached = pins;
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

const NONE: PinnedTab[] = [];

export function usePinnedTabs() {
  const pins = useSyncExternalStore(subscribe, read, () => NONE);
  const isPinned = (path: string, section: string) =>
    pins.some((pin) => pin.path === path && pin.section === section);
  const toggle = (pin: PinnedTab) =>
    write(
      isPinned(pin.path, pin.section)
        ? pins.filter((item) => !(item.path === pin.path && item.section === pin.section))
        : [...pins, pin],
    );
  /** Gives a pin its sub-tab's icon when it has none yet, or when the screen changed it. */
  const setIcon = (path: string, section: string, icon: string | undefined) => {
    if (!icon || !pins.some((pin) => pin.path === path && pin.section === section && pin.icon !== icon)) return;
    write(pins.map((pin) => (pin.path === path && pin.section === section ? { ...pin, icon } : pin)));
  };
  return { pins, isPinned, toggle, setIcon };
}

/** The link a pinned sub-tab opens. */
export function pinnedHref(pin: PinnedTab) {
  return `${pin.path}?section=${encodeURIComponent(pin.section)}`;
}

/**
 * A pinned sub-tab of the screen already open switches section in place, since the page is not
 * opened again. True when that was the case and the link should not navigate.
 */
export function openPinnedInPlace(href: string, pathname: string) {
  const [path, query] = href.split("?");
  if (!query || path !== pathname) return false;
  const section = new URLSearchParams(query).get("section");
  if (!section) return false;
  window.history.replaceState(window.history.state, "", href);
  window.dispatchEvent(new CustomEvent(OPEN_SECTION_EVENT, { detail: { path, section } }));
  return true;
}
