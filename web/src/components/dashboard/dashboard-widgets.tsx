"use client";

import { CustomWidgets, type WidgetMetric, type WidgetSeries } from "@/components/dashboard/custom-widgets";
import { COMPANY_BLOCKS } from "@/components/dashboard/dashboard-stats";
import { COMPANY_TABLES } from "@/components/dashboard/table-sources";
import { useDashboardQuery } from "@/hooks/use-dashboard";

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** A month's short name: « mars », « déc. 2025 » when it is not this year. */
export function monthLabel(year: number, month: number) {
  const name = MONTHS[month - 1] ?? "";
  return year === new Date().getFullYear() ? name : `${name} ${year}`;
}

/** The company dashboard as a board: its own sections and the widgets added to it. */
export function CompanyWidgets({
  editing,
  onEditingChange,
}: {
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  const { data } = useDashboardQuery();
  const v = (value: number | undefined) => (data ? (value ?? 0) : undefined);

  const metrics: WidgetMetric[] = [
    { key: "facture-mois", label: "Facturé ce mois-ci", value: v(data?.billedThisMonth), format: "argent", href: "/factures" },
    { key: "facture-mois-dernier", label: "Facturé le mois dernier", value: v(data?.billedLastMonth), format: "argent", href: "/factures" },
    { key: "profit-mois", label: "Profit ce mois-ci", value: v(data?.profitThisMonth), format: "argent", href: "/rapports" },
    { key: "a-recevoir", label: "À recevoir", value: v(data?.outstanding), format: "argent", href: "/factures" },
    { key: "en-retard", label: "En retard", value: v(data?.overdue), format: "argent", href: "/factures" },
    { key: "factures-en-retard", label: "Factures en retard", value: v(data?.overdueInvoiceCount), format: "nombre", href: "/factures" },
    { key: "depense-mois", label: "Dépensé ce mois-ci", value: v(data?.spentThisMonth), format: "argent", href: "/achats" },
    { key: "projets-actifs", label: "Projets actifs", value: v(data?.activeProjects), format: "nombre", href: "/projets" },
    { key: "a-facturer", label: "Projets à facturer", value: v(data?.toInvoice), format: "nombre", href: "/projets" },
    { key: "heures-semaine", label: "Heures cette semaine", value: v(data?.hoursThisWeek), format: "heures", href: "/temps" },
  ];

  const months = data?.months ?? [];
  const series: WidgetSeries[] = [
    {
      key: "facture",
      label: "Facturé par mois",
      format: "argent",
      points: months.map((m) => ({ label: monthLabel(m.year, m.month), value: m.billed })),
    },
    {
      key: "profit",
      label: "Profit par mois",
      format: "argent",
      points: months.map((m) => ({ label: monthLabel(m.year, m.month), value: m.profit })),
    },
    {
      key: "factures",
      label: "Factures émises par mois",
      format: "nombre",
      points: months.map((m) => ({ label: monthLabel(m.year, m.month), value: m.invoices })),
    },
  ];

  return (
    <CustomWidgets
      editing={editing}
      onEditingChange={onEditingChange}
      blocks={COMPANY_BLOCKS}
      tables={COMPANY_TABLES}
      metrics={metrics}
      series={series}
      suggestedLinks={[
        { label: "Clients", href: "/clients" },
        { label: "Projets", href: "/projets" },
        { label: "Soumissions", href: "/soumissions" },
        { label: "Facturation", href: "/factures" },
        { label: "Inventaire", href: "/inventaire" },
        { label: "Rapports", href: "/rapports" },
      ]}
    />
  );
}
