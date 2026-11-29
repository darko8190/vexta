import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { TermsText } from "@/components/terms/terms-text";

export const metadata: Metadata = {
  title: "Conditions d'utilisation — Vexta",
};

/** The terms of use, readable by anyone, before or after signing up. */
export default function TermsPage() {
  return (
    <main className="min-h-dvh bg-background px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Vexta
        </Link>
        <h1 className="mb-6 text-2xl font-semibold tracking-tight text-foreground">Conditions d&apos;utilisation</h1>
        <TermsText />
      </div>
    </main>
  );
}
