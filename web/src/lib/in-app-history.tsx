"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

// How many pages this tab has moved through inside Vexta since it was loaded. A page opened
// directly (typed address, home-screen app) has no referrer, yet after one click inside the app
// the previous page is still ours to go back to; the referrer alone would not say so.
let moves = 0;

/**
 * Counts the app's own page changes. Mounted once, at the root, in its own Suspense: the address
 * is only known at request time, and outside a boundary it would stop every page prerendering.
 */
export function InAppHistoryTracker() {
  return (
    <Suspense fallback={null}>
      <Tracker />
    </Suspense>
  );
}

function Tracker() {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else moves += 1;
  }, [pathname]);
  return null;
}

/** Whether the previous history entry is a Vexta page, so going back stays in the app. */
export function cameFromApp() {
  if (typeof window === "undefined" || window.history.length <= 1) return false;
  return moves > 0 || document.referrer.startsWith(window.location.origin);
}
