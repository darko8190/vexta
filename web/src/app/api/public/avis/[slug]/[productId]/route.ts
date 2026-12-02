import { NextRequest, NextResponse } from "next/server";
import { apiFetch, isUnreachable } from "@/lib/api-server";

/**
 * A product's reviews, for anybody reading its page.
 *
 * Its own route rather than the generic proxy, which refuses a call with no session. No token is
 * forwarded: the API endpoint is anonymous and checks that the page and the product are public.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string; productId: string }> },
) {
  const { slug, productId } = await params;
  const response = await apiFetch(
    `/api/public/companies/${encodeURIComponent(slug)}/produits/${encodeURIComponent(productId)}/avis`,
  );
  if (isUnreachable(response)) return response;

  const text = await response.text();
  return new NextResponse(text || null, {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") ?? "application/json" },
  });
}
