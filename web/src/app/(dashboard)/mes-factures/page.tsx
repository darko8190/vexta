"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CreditCard, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmEmailBanner } from "@/components/personal/confirm-email-banner";
import { useMyInvoicesQuery } from "@/hooks/use-personal-profile";
import { invoiceStatusBadgeVariant, invoiceStatusLabels } from "@/lib/labels";
import { formatAmount } from "@/lib/money";
import { formatDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";

/**
 * Every invoice this person has been sent, from every company that has one for them.
 *
 * Pattern: List / Index. The question somebody opens it with is "what do I still owe", so what
 * is owed sorts first and the payment link is on the row rather than a click away.
 *
 * Nothing here is editable. A customer reads their invoice; arguing with one goes to the
 * company, and paying one goes through the link the company's own Stripe account issued.
 */
export default function MyInvoicesPage() {
  const router = useRouter();
  const { data, isLoading, isError, error, refetch } = useMyInvoicesQuery();

  // ?filtre=a-payer from the dashboard's « À payer » tile: only what is still owed.
  const [onlyOwed, setOnlyOwed] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("filtre") === "a-payer",
  );
  const all = data ?? [];
  const owed = all.reduce((total, invoice) => total + invoice.outstanding, 0);
  const invoices = onlyOwed ? all.filter((invoice) => invoice.outstanding > 0) : all;

  return (
    <div>
      <PageHeader
        title="Mes factures"
        description="Ce que les entreprises de Vexta vous ont facturé."
      />

      <ConfirmEmailBanner />

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : isError ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : all.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <EmptyState
              icon={FileText}
              title="Aucune facture"
              description="Les factures qu'une entreprise vous envoie depuis Vexta apparaissent ici, même si vous n'avez pas de compte chez elle."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="Factures affichées" className="inline-flex rounded-lg border border-border p-0.5">
              {[
                { value: false, label: "Toutes" },
                { value: true, label: "À payer" },
              ].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  role="radio"
                  aria-checked={onlyOwed === option.value}
                  onClick={() => setOnlyOwed(option.value)}
                  className={cn(
                    "rounded-md px-3 py-1 text-sm transition-colors",
                    onlyOwed === option.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {owed > 0 && (
              <p className="text-sm text-foreground">
                À payer : <strong className="tabular-nums">{formatAmount(owed)}</strong>
              </p>
            )}
          </div>
          {invoices.length === 0 && (
            <p className="rounded-lg border border-border bg-muted/40 px-3 py-4 text-sm text-muted-foreground">
              Rien à payer : toutes vos factures sont réglées.
            </p>
          )}

          <ul className="grid gap-2">
            {invoices.map((invoice) => (
              <li
                key={invoice.id}
                // The whole row opens the invoice; the links and buttons on it keep their own job.
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest("a,button")) return;
                  router.push(`/mes-factures/${invoice.id}`);
                }}
                className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:border-primary/50 hover:bg-muted/30"
              >
                <div className="min-w-0">
                  <p className="font-medium text-foreground">
                    <Link href={`/mes-factures/${invoice.id}`} className="hover:underline">
                      {invoice.number}
                    </Link>
                    <span className="font-normal text-muted-foreground">
                      {" · "}
                      {invoice.companySlug ? (
                        <Link href={`/e/${invoice.companySlug}`} className="hover:underline">
                          {invoice.companyName}
                        </Link>
                      ) : (
                        invoice.companyName
                      )}
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Émise le {formatDateOnly(invoice.issueDate)} · échéance{" "}
                    {formatDateOnly(invoice.dueDate)}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="font-medium tabular-nums text-foreground">
                      {formatAmount(invoice.total, invoice.currency)}
                    </p>
                    {/* Said only when it differs from the total: on an untouched invoice the
                        two figures are the same number printed twice. */}
                    {invoice.outstanding > 0 && invoice.paid > 0 && (
                      <p className="text-xs tabular-nums text-muted-foreground">
                        reste {formatAmount(invoice.outstanding, invoice.currency)}
                      </p>
                    )}
                  </div>

                  <Badge variant={invoiceStatusBadgeVariant[invoice.status]}>
                    {invoiceStatusLabels[invoice.status]}
                  </Badge>

                  <Link
                    href={`/mes-factures/${invoice.id}`}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                  >
                    <FileText className="size-4" />
                    Consulter
                  </Link>

                  {invoice.payToken && (
                    <Link
                      href={`/facture/${invoice.payToken}`}
                      className={cn(buttonVariants({ size: "sm" }))}
                    >
                      <CreditCard className="size-4" />
                      Payer
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
