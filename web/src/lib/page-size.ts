/**
 * How many rows a paged list shows, chosen in the pagination bar and remembered on this device.
 * Applied to every paged request (see api.ts), so each list follows it without each one having
 * to carry it.
 */
export const PAGE_SIZES = [10, 20, 50, 100] as const;
const KEY = "vexta.page-size";
export const DEFAULT_PAGE_SIZE = 20;

export function getPageSize(): number {
  try {
    const value = Number(window.localStorage.getItem(KEY));
    return (PAGE_SIZES as readonly number[]).includes(value) ? value : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

export function setPageSize(value: number) {
  try {
    window.localStorage.setItem(KEY, String(value));
  } catch {
    // Storage blocked: the default stays.
  }
  window.dispatchEvent(new Event(EVENT));
}

const EVENT = "vexta-page-size";

/** For useSyncExternalStore: every bar on screen shows the same choice. */
export function subscribePageSize(callback: () => void) {
  window.addEventListener(EVENT, callback);
  return () => window.removeEventListener(EVENT, callback);
}

/** Adds the chosen page size to a paged GET that does not name one itself. */
export function withPageSize(path: string): string {
  if (typeof window === "undefined") return path;
  const [base, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  if (!params.has("page") || params.has("pageSize")) return path;
  params.set("pageSize", String(getPageSize()));
  return `${base}?${params.toString()}`;
}
