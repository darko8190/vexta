"use client";

import { useEffect } from "react";

// How many pages this tab has moved to inside Vexta since it was loaded. A page opened directly
// (typed address, home-screen app) has no referrer, yet after one click inside the app the
// previous page is still ours to go back to; the referrer alone would not say so.
let moves = 0;
let installed = false;

/**
 * Counts the app's own page changes, by watching the history entries the router pushes. Mounted
 * once, at the root. It reads no address: a hook that did would need a Suspense boundary around
 * the whole app to prerender, and that boundary differs between server and client.
 */
export function InAppHistoryTracker() {
  useEffect(() => {
    if (installed) return;
    installed = true;
    const push = window.history.pushState.bind(window.history);
    window.history.pushState = (...args: Parameters<History["pushState"]>) => {
      moves += 1;
      return push(...args);
    };
  }, []);
  return null;
}

/** Whether the previous history entry is a Vexta page, so going back stays in the app. */
export function cameFromApp() {
  if (typeof window === "undefined" || window.history.length <= 1) return false;
  return moves > 0 || document.referrer.startsWith(window.location.origin);
}
