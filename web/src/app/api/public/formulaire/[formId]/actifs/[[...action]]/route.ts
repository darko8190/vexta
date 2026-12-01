import { NextRequest, NextResponse } from "next/server";
import { apiFetch, isUnreachable } from "@/lib/api-server";
import { getToken } from "@/lib/session";

/**
 * The assets an « Actif du client » question offers, and the code that opens them to somebody
 * without an account: actifs, actifs/connus, actifs/code, actifs/verifier.
 *
 * Its own route because the generic proxy refuses a call with no session, and these are made
 * precisely by people who have none. The session is passed on when there is one, and the
 * visitor's address too: the API holds each visitor to a few codes an hour, and without it every
 * visitor would look like this server and share one count.
 */
const ACTIONS = new Set(["", "connus", "code", "verifier"]);

function target(formId: string, action: string): string {
  return `/api/public/formulaires/${encodeURIComponent(formId)}/actifs${action ? `/${action}` : ""}`;
}

async function headersFor(request: NextRequest): Promise<Record<string, string>> {
  const token = await getToken();
  const forwarded = request.headers.get("x-forwarded-for");
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(forwarded ? { "X-Forwarded-For": forwarded } : {}),
  };
}

async function relay(response: Response): Promise<Response> {
  if (isUnreachable(response)) return response;
  const text = await response.text();
  return new NextResponse(text || null, {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") ?? "application/json" },
  });
}

type Params = { params: Promise<{ formId: string; action?: string[] }> };

export async function GET(request: NextRequest, { params }: Params) {
  const { formId, action } = await params;
  if ((action ?? []).length > 0) return NextResponse.json({ message: "Introuvable." }, { status: 404 });
  const jeton = request.nextUrl.searchParams.get("jeton");
  return relay(
    await apiFetch(`${target(formId, "")}${jeton ? `?jeton=${encodeURIComponent(jeton)}` : ""}`, {
      headers: await headersFor(request),
    }),
  );
}

export async function POST(request: NextRequest, { params }: Params) {
  const { formId, action } = await params;
  const name = (action ?? []).join("/");
  if (!name || !ACTIONS.has(name)) return NextResponse.json({ message: "Introuvable." }, { status: 404 });
  return relay(
    await apiFetch(target(formId, name), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await headersFor(request)) },
      body: await request.text(),
    }),
  );
}
