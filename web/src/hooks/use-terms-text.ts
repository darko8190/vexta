"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { TERMS_UPDATED, TERMS_VERSION, termsSections, type TermsSection } from "@/lib/terms";

export interface TermsTextResponse {
  version: string;
  updatedAt: string | null;
  /** Null while the built-in text (lib/terms.ts) is in force. */
  sections: TermsSection[] | null;
}

const KEY = ["conditions", "texte"];

function fetchText() {
  return api.get<TermsTextResponse>("conditions/texte");
}

function updatedLabel(updatedAt: string | null) {
  if (!updatedAt) return TERMS_UPDATED;
  return new Intl.DateTimeFormat("fr-CA", { day: "numeric", month: "long", year: "numeric" }).format(new Date(updatedAt));
}

/**
 * The terms in force: what the super admin last published, or the built-in text until then.
 * The built-in text shows while the request is in flight, so the window is never empty.
 */
export function useTermsText() {
  const { data, isLoading } = useQuery({ queryKey: KEY, queryFn: fetchText, staleTime: 5 * 60_000 });
  return {
    version: data?.version ?? TERMS_VERSION,
    updated: data?.sections ? updatedLabel(data.updatedAt) : TERMS_UPDATED,
    sections: data?.sections ?? termsSections,
    isLoading,
  };
}

/** The version in force, asked at the moment it is accepted. */
export async function currentTermsVersion() {
  try {
    return (await fetchText()).version;
  } catch {
    return TERMS_VERSION;
  }
}
