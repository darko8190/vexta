import { cache } from "react";
import { apiFetch } from "@/lib/api-server";
import type { PublicCompany } from "@/lib/types";

/**
 * One fetch per request, shared by the metadata and the page.
 *
 * `cache` rather than Next's own fetch deduplication: the call is deliberately uncached — a
 * company that publishes a correction expects to see it — and an uncached fetch is not deduped,
 * so without this the API would answer the same question twice for every visitor.
 */
export const loadCompany = cache(async (slug: string): Promise<PublicCompany | null> => {
  const response = await apiFetch(`/api/public/companies/${encodeURIComponent(slug)}`, {
    timeoutMs: 5_000,
  });

  // Unknown slug, and unpublished page, are the same answer from the API on purpose. Anything
  // else that goes wrong lands here too: a stranger has no account to sign into and no way to
  // act on "the service is down", so they are told the page is not there rather than shown a
  // failure that belongs to us.
  if (!response.ok) return null;

  try {
    return (await response.json()) as PublicCompany;
  } catch {
    return null;
  }
});
