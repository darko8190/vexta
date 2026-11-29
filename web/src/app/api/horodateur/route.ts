import { NextRequest, NextResponse } from "next/server";
import { clearToken, setToken } from "@/lib/session";
import { apiFetch, isUnreachable } from "@/lib/api-server";

/** A time clock session lasts a work day at most; the device signs out sooner on its own. */
const KIOSK_SESSION_SECONDS = 60 * 60 * 12;

/** What the device is, read with its key before anybody types. */
export async function GET(request: NextRequest) {
  const key = request.headers.get("x-horodateur-cle") ?? "";
  const response = await apiFetch("/api/horodateur/appareil", { headers: { "X-Horodateur-Cle": key } });
  if (isUnreachable(response)) return response;
  const data = await response.json().catch(() => null);
  return NextResponse.json(data ?? {}, { status: response.status });
}

/** An employee's code on the device: their session, as a sign-in would give it. */
export async function POST(request: NextRequest) {
  const body = await request.json();
  const response = await apiFetch("/api/horodateur/connexion", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (isUnreachable(response)) return response;

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    return NextResponse.json(data ?? { message: "Ce code n'est pas reconnu." }, { status: response.status });
  }

  // Whoever was signed in on the device before is signed out first: one person at a time.
  await clearToken();
  await setToken(data.accessToken, KIOSK_SESSION_SECONDS);
  return NextResponse.json({ user: data.user, inactivityMinutes: data.inactivityMinutes });
}
