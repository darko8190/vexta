/**
 * What a time clock device keeps in its own browser: its key, and whether the session open on
 * it was opened by an employee's code — which is what brings the « Déconnexion » bar and the
 * automatic sign-out.
 */
const KEY = "vx-horodateur-cle";
const SESSION = "vx-horodateur-session";

function read(name: string): string | null {
  try {
    return window.localStorage.getItem(name);
  } catch {
    return null;
  }
}

function write(name: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(name);
    else window.localStorage.setItem(name, value);
  } catch {
    // Storage blocked: the device works for this page only.
  }
}

export const timeClockKey = () => read(KEY);
export const setTimeClockKey = (value: string | null) => write(KEY, value);

/** Minutes of inactivity before sign-out, when the session came from the time clock. */
export function timeClockSession(): number | null {
  const raw = read(SESSION);
  const minutes = raw ? Number(raw) : NaN;
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
}

export const setTimeClockSession = (minutes: number | null) => write(SESSION, minutes === null ? null : String(minutes));
