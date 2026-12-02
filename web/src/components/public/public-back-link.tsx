"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { cameFromApp } from "@/lib/in-app-history";

/**
 * The way back from a public page: back in history when the visitor arrived from inside Vexta,
 * which returns them to the list they were reading (Magasiner, the directory, the company's
 * catalogue) with its search intact; to `fallback` otherwise, when the page was opened from a link.
 *
 * Going back rather than to a fixed address matters: pushing the page they came from would put a
 * new entry on top, and the browser's own back button would then return them here, in a loop.
 *
 * `signedInOnly`: the company page offers it only to a signed-in visitor, since a stranger who
 * landed there from a search engine has nowhere in Vexta to go back to.
 */
export function PublicBackLink({
  fallback = "/entreprises",
  signedInOnly = true,
}: {
  fallback?: string;
  signedInOnly?: boolean;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();

  if (signedInOnly && (loading || !user)) return null;

  function goBack() {
    if (cameFromApp()) router.back();
    else router.push(fallback);
  }

  return (
    <Button variant="ghost" size="sm" onClick={goBack}>
      <ArrowLeft className="size-4" />
      Retour
    </Button>
  );
}
