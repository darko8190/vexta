"use client";

import Link from "next/link";
import { ClipboardPen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { PageHeader } from "@/components/layout/page-header";
import { useMyQuotesQuery } from "@/hooks/use-personal-profile";
import { formatDateOnly } from "@/lib/dates";
import { quoteStatusBadgeVariant, quoteStatusLabels } from "@/lib/labels";
import { formatAmount } from "@/lib/money";
import { cn } from "@/lib/utils";

/**
 * Every quote the companies of Vexta sent this person.
 *
 * Pattern: List / Index. What waits for an answer comes first, with the button to answer it.
 */
export default function MyQuotesPage() {
  const { data, isLoading, isError, error, refetch } = useMyQuotesQuery();
  const quotes = data ?? [];
  const waiting = quotes.filter((quote) => quote.status === "Envoyee").length;

  return (
    <div>
      <PageHeader
        title="Mes soumissions"
        description={
          waiting > 0
            ? `${waiting} soumission${waiting > 1 ? "s attendent" : " attend"} votre réponse.`
            : "Les prix que les entreprises de Vexta vous ont proposés."
        }
      />

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : isError ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : quotes.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <EmptyState
              icon={ClipboardPen}
              title="Aucune soumission"
              description="Quand une entreprise vous envoie une soumission depuis Vexta, elle apparaît ici et vous pouvez y répondre."
            />
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-2">
          {quotes.map((quote) => (
            <li key={quote.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{quote.label}</span>
                    <Badge variant={quoteStatusBadgeVariant[quote.status]}>{quoteStatusLabels[quote.status]}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {quote.companyName}
                    {quote.issuedOn && ` · le ${formatDateOnly(quote.issuedOn)}`}
                    {quote.validUntil && quote.status === "Envoyee" && ` · valide jusqu'au ${formatDateOnly(quote.validUntil)}`}
                  </p>
                  {quote.description && (
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{quote.description}</p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className="text-lg font-semibold tabular-nums text-foreground">
                    {formatAmount(quote.total, quote.currency)}
                  </span>
                  {quote.responseToken && (
                    <Link
                      href={`/reponse-soumission/${quote.responseToken}`}
                      className={cn(buttonVariants({ size: "sm" }))}
                    >
                      Voir et répondre
                    </Link>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
