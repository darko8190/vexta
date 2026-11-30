"use client";

import { CustomWidgets } from "@/components/dashboard/custom-widgets";
import { PERSONAL_TABLES } from "@/components/dashboard/table-sources";
import { monthLabel } from "@/components/dashboard/dashboard-widgets";

import Link from "next/link";
import {
  AlertCircle,
  Briefcase,
  Car,
  CheckCircle2,
  ChevronRight,
  ClipboardPen,
  FileText,
  FileUser,
  Handshake,
  ShoppingBag,
  Store,
  Wallet,
  Wrench,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useMyCompaniesQuery } from "@/hooks/use-my-companies";
import {
  useMyApplicationsQuery,
  useMyAssetsQuery,
  useMyInvoicesQuery,
  useMyJobsQuery,
  useMyOrdersQuery,
  useMyQuotesQuery,
  usePersonalProfileQuery,
} from "@/hooks/use-personal-profile";
import { formatDateOnly } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { cn } from "@/lib/utils";

const OPEN_ORDER = new Set(["Recue", "EnPreparation", "Prete", "EnAttenteDePaiement"]);
const OPEN_APPLICATION = new Set(["Nouveau", "Entrevue"]);

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

/** One figure that opens the screen behind it. */
function Tile({
  href,
  label,
  value,
  hint,
  icon: Icon,
  loading,
  tone,
}: {
  href: string;
  label: string;
  value: string | number;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  loading?: boolean;
  tone?: "warning" | "success";
}) {
  return (
    <Link
      href={href}
      className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Card
        className={cn(
          "h-full transition-colors hover:border-primary/50",
          tone === "warning" && "border-amber-500/50",
        )}
      >
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
          <Icon
            className={cn(
              "size-4 text-muted-foreground",
              tone === "warning" && "text-amber-600 dark:text-amber-400",
              tone === "success" && "text-emerald-600 dark:text-emerald-400",
            )}
          />
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-8 w-24" />
          ) : (
            <p className="text-2xl font-semibold tabular-nums text-foreground">{value}</p>
          )}
          {hint && !loading && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </CardContent>
      </Card>
    </Link>
  );
}

/**
 * A person's own screen, first in their space: what they owe and have paid, their orders,
 * jobs, offers, the things companies maintain for them, and what is left to do on their CV.
 *
 * Pattern 4 — Dashboard / Overview. Every tile opens the list behind it; the « À faire » card
 * gathers what asks for an action, so nothing has to be looked for.
 */
export function PersonalDashboard({
  editing,
  onEditingChange,
}: {
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  const invoices = useMyInvoicesQuery();
  const orders = useMyOrdersQuery();
  const jobs = useMyJobsQuery();
  const applications = useMyApplicationsQuery();
  const assets = useMyAssetsQuery();
  const profile = usePersonalProfileQuery();
  const companies = useMyCompaniesQuery();
  const quotes = useMyQuotesQuery();
  const quotesWaiting = (quotes.data ?? []).filter((quote) => quote.status === "Envoyee");

  const today = todayIso();
  const soon = addDaysIso(60);

  const invoiceList = invoices.data ?? [];
  const unpaid = invoiceList.filter((invoice) => invoice.outstanding > 0);
  const owed = unpaid.reduce((sum, invoice) => sum + invoice.outstanding, 0);
  const paid = invoiceList.reduce((sum, invoice) => sum + invoice.paid, 0);
  const late = unpaid.filter((invoice) => invoice.dueDate < today);

  const orderList = orders.data ?? [];
  const openOrders = orderList.filter((order) => OPEN_ORDER.has(order.status));

  const applicationList = applications.data ?? [];
  const offers = applicationList.filter((application) => application.status === "Offre");
  const pending = applicationList.filter((application) => OPEN_APPLICATION.has(application.status));

  const assetList = (assets.data ?? []).filter((asset) => asset.isActive);
  const maintenances = assetList
    .flatMap((asset) => asset.maintenances.map((maintenance) => ({ ...maintenance, asset: asset.label })))
    .filter((maintenance) => maintenance.nextDue <= soon)
    .sort((a, b) => a.nextDue.localeCompare(b.nextDue));

  const cv = profile.data;
  const cvChecks = cv
    ? [
        { label: "un titre", done: Boolean(cv.headline?.trim()) },
        { label: "un résumé", done: Boolean(cv.summary?.trim()) },
        { label: "votre téléphone", done: Boolean(cv.phone?.trim()) },
        { label: "votre ville", done: Boolean(cv.city?.trim()) },
        { label: "vos compétences", done: (cv.credentials?.length ?? 0) > 0 || Boolean(cv.skills?.trim()) },
        { label: "votre CV en PDF", done: Boolean(cv.resumeMediaAssetId) },
      ]
    : [];
  const cvDone = cvChecks.filter((check) => check.done).length;
  const cvPercent = cvChecks.length ? Math.round((cvDone / cvChecks.length) * 100) : 0;
  const cvMissing = cvChecks.filter((check) => !check.done).map((check) => check.label);

  const todo: { key: string; href: string; icon: typeof AlertCircle; text: string; tone?: "warning" }[] = [
    ...late.map((invoice) => ({
      key: `late-${invoice.id}`,
      href: `/mes-factures/${invoice.id}`,
      icon: AlertCircle,
      tone: "warning" as const,
      text: `Facture ${invoice.number} de ${invoice.companyName} en retard : ${formatAmount(invoice.outstanding, invoice.currency)}`,
    })),
    ...unpaid
      .filter((invoice) => invoice.dueDate >= today)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 3)
      .map((invoice) => ({
        key: `due-${invoice.id}`,
        href: `/mes-factures/${invoice.id}`,
        icon: Wallet,
        text: `Facture ${invoice.number} de ${invoice.companyName} à payer avant le ${formatDateOnly(invoice.dueDate)} : ${formatAmount(invoice.outstanding, invoice.currency)}`,
      })),
    ...quotesWaiting.map((quote) => ({
      key: `quote-${quote.id}`,
      href: quote.responseToken ? `/reponse-soumission/${quote.responseToken}` : "/mes-soumissions",
      icon: ClipboardPen,
      text: `Soumission ${quote.label} de ${quote.companyName} à répondre : ${formatAmount(quote.total, quote.currency)}`,
    })),
    ...offers.map((offer) => ({
      key: `offer-${offer.candidateId}`,
      href: "/mes-emplois",
      icon: Handshake,
      text: `${offer.companyName} vous fait une offre : ${offer.jobTitle}`,
    })),
    ...maintenances.slice(0, 3).map((maintenance, index) => ({
      key: `maint-${index}`,
      href: "/mes-actifs",
      icon: Wrench,
      tone: maintenance.nextDue < today ? ("warning" as const) : undefined,
      text: `${maintenance.label} — ${maintenance.asset}, ${maintenance.nextDue < today ? "dû depuis le" : "prévu le"} ${formatDateOnly(maintenance.nextDue)}`,
    })),
    ...(cv && cvPercent < 100
      ? [
          {
            key: "cv",
            href: "/mon-cv",
            icon: FileUser,
            text: `Complétez votre CV : ajoutez ${cvMissing.slice(0, 3).join(", ")}${cvMissing.length > 3 ? "…" : ""}`,
          },
        ]
      : []),
  ];

  const loadingTodo = invoices.isLoading || applications.isLoading || assets.isLoading || profile.isLoading;

  const payments = (
    <section aria-label="Mes paiements" className="grid gap-4 @xl:grid-cols-3">
      <Tile
        href="/mes-factures?filtre=a-payer"
        label="À payer"
        value={formatAmount(owed)}
        hint={
          unpaid.length === 0
            ? "Rien à payer"
            : `${unpaid.length} facture${unpaid.length > 1 ? "s" : ""}${late.length ? `, dont ${late.length} en retard` : ""}`
        }
        icon={Wallet}
        tone={late.length ? "warning" : undefined}
        loading={invoices.isLoading}
      />
      <Tile
        href="/mes-factures"
        label="Payé"
        value={formatAmount(paid)}
        hint="Le total de vos paiements"
        icon={CheckCircle2}
        tone="success"
        loading={invoices.isLoading}
      />
      <Tile
        href="/mes-factures"
        label="Mes factures"
        value={invoiceList.length}
        hint="De toutes vos entreprises"
        icon={FileText}
        loading={invoices.isLoading}
      />
    </section>
  );

  const todoCard = (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="text-base">À faire</CardTitle>
      </CardHeader>
      <CardContent>
        {loadingTodo ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : todo.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
            Tout est à jour. Rien ne vous attend.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {todo.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="flex items-center gap-3 py-2.5 text-sm text-foreground transition-colors hover:text-primary"
                >
                  <item.icon
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground",
                      item.tone === "warning" && "text-amber-600 dark:text-amber-400",
                    )}
                  />
                  <span className="min-w-0 flex-1">{item.text}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );

  const cvCard = (
    <Link href="/mon-cv" className="block h-full rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <Card className="h-full transition-colors hover:border-primary/50">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Mon CV</CardTitle>
          <FileUser className="size-4 text-muted-foreground" />
        </CardHeader>
        <CardContent className="space-y-3">
          {profile.isLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <>
              <p className="text-2xl font-semibold tabular-nums text-foreground">{cvPercent} %</p>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-primary" style={{ width: `${cvPercent}%` }} />
              </div>
              <p className="text-sm text-muted-foreground">
                {cvPercent === 100
                  ? "Votre CV est complet : les entreprises voient tout ce qu'il faut."
                  : `Il manque ${cvMissing.join(", ")}.`}
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </Link>
  );

  const activity = (
    <section aria-label="Mon activité" className="grid gap-4 @lg:grid-cols-2 @3xl:grid-cols-3">
      <Tile
        href="/mes-commandes"
        label="Mes commandes"
        value={openOrders.length}
        hint={`En cours · ${orderList.length} au total`}
        icon={ShoppingBag}
        loading={orders.isLoading}
      />
      <Tile
        href="/mes-soumissions"
        label="Mes soumissions"
        value={quotesWaiting.length}
        hint={`À répondre · ${(quotes.data ?? []).length} au total`}
        icon={ClipboardPen}
        tone={quotesWaiting.length ? "warning" : undefined}
        loading={quotes.isLoading}
      />
      <Tile
        href="/mes-emplois"
        label="Offres en attente"
        value={offers.length}
        hint={
          pending.length
            ? `${pending.length} candidature${pending.length > 1 ? "s" : ""} en cours`
            : "Aucune candidature en cours"
        }
        icon={Handshake}
        tone={offers.length ? "warning" : undefined}
        loading={applications.isLoading}
      />
      <Tile
        href="/mes-emplois"
        label="Mes emplois"
        value={(jobs.data ?? []).length}
        hint={(jobs.data ?? []).map((job) => job.companyName).slice(0, 2).join(", ") || "Aucun emploi pour l'instant"}
        icon={Briefcase}
        loading={jobs.isLoading}
      />
      <Tile
        href="/mes-actifs"
        label="Mes actifs"
        value={assetList.length}
        hint={
          maintenances.length
            ? `Prochain entretien le ${formatDateOnly(maintenances[0].nextDue)}`
            : "Aucun entretien prévu bientôt"
        }
        icon={Car}
        loading={assets.isLoading}
      />
      <Tile
        href="/mes-entreprises"
        label="Mes entreprises"
        value={(companies.data ?? []).length}
        hint="Celles que vous gérez"
        icon={Store}
        loading={companies.isLoading}
      />
    </section>
  );

  return (
    <CustomWidgets
      editing={editing}
      onEditingChange={onEditingChange}
      tables={PERSONAL_TABLES}
      blocks={[
        { key: "paiements", label: "Mes paiements", size: "Grand", render: () => payments },
        { key: "a-faire", label: "À faire", size: "Large", render: () => todoCard },
        { key: "cv", label: "Mon CV", size: "Petit", render: () => cvCard },
        { key: "activite", label: "Mon activité", size: "Grand", render: () => activity },
      ]}
      metrics={[
        { key: "a-payer", label: "À payer", value: invoices.data ? owed : undefined, format: "argent", href: "/mes-factures?filtre=a-payer" },
        { key: "paye", label: "Payé", value: invoices.data ? paid : undefined, format: "argent", href: "/mes-factures" },
        { key: "factures-retard", label: "Factures en retard", value: invoices.data ? late.length : undefined, format: "nombre", href: "/mes-factures?filtre=a-payer" },
        { key: "commandes", label: "Commandes en cours", value: orders.data ? openOrders.length : undefined, format: "nombre", href: "/mes-commandes" },
        { key: "soumissions", label: "Soumissions à répondre", value: quotes.data ? quotesWaiting.length : undefined, format: "nombre", href: "/mes-soumissions" },
        { key: "offres", label: "Offres d'emploi reçues", value: applications.data ? offers.length : undefined, format: "nombre", href: "/mes-emplois" },
        { key: "actifs", label: "Mes actifs", value: assets.data ? assetList.length : undefined, format: "nombre", href: "/mes-actifs" },
      ]}
      series={[
        { key: "paye", label: "Payé par mois", format: "argent", points: byMonth(invoiceList, (invoice) => invoice.paid) },
        { key: "facture", label: "Facturé par mois", format: "argent", points: byMonth(invoiceList, (invoice) => invoice.paid + invoice.outstanding) },
        { key: "commandes", label: "Commandes par mois", format: "nombre", points: byMonth(orderList.map((order) => ({ issueDate: order.createdAt })), () => 1) },
      ]}
      suggestedLinks={[
        { label: "Mes factures", href: "/mes-factures" },
        { label: "Mes commandes", href: "/mes-commandes" },
        { label: "Mon CV", href: "/mon-cv" },
        { label: "Magasiner", href: "/magasiner" },
        { label: "Rechercher un emploi", href: "/emplois" },
      ]}
    />
  );
}

/** Twelve months, oldest first, each summing what falls in it by its date. */
function byMonth<T extends { issueDate: string }>(rows: T[], amount: (row: T) => number) {
  const now = new Date();
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return {
      label: monthLabel(date.getFullYear(), date.getMonth() + 1),
      value: rows.filter((row) => row.issueDate.startsWith(key)).reduce((sum, row) => sum + amount(row), 0),
    };
  });
}
