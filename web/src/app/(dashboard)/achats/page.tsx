"use client";

import { useState } from "react";
import { FileText, Receipt } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SectionNav, type NavSection } from "@/components/layout/section-nav";
import { useSectionCountsQuery } from "@/hooks/use-section-counts";
import { ExpensesSection } from "@/components/purchasing/expenses-section";
import { SectionPlaceholder } from "@/components/projects/detail/section-placeholder";

/**
 * Money already spent, and money being asked for.
 *
 * Dépenses holds real records; Factures fournisseurs is in place and empty. It is the same
 * reason a half-built record shows its empty sections: the rail is the plan, and a page that
 * grows a rail later moves everything somebody had learned the position of.
 */
export default function PurchasingPage() {
  const [section, setSection] = useState("depenses");
  const { data: counts } = useSectionCountsQuery();

  const sections: NavSection[] = [
    { key: "depenses", label: "Dépenses", count: counts?.expenses ?? 0, icon: Receipt },
    { key: "factures-fournisseurs", label: "Factures fournisseurs", count: 0, icon: FileText },
  ];

  return (
    <div>
      <PageHeader
        title="Achats/Dépenses"
        description="Ce qui est sorti : les dépenses de chantier, et ce qui viendra s'ajouter."
      />

      {/* The rail sits beside the content from md up and becomes a scrollable row below it. */}
      <div className="flex flex-col gap-4 md:flex-row md:gap-6">
        <SectionNav
          sections={sections}
          active={section}
          onSelect={setSection}
          label="Sections des achats"
        />

        <div className="min-w-0 flex-1">
          {section === "depenses" && <ExpensesSection />}
          {section === "factures-fournisseurs" && (
            <SectionPlaceholder
              icon={FileText}
              title="Factures fournisseurs"
              description="Ce que vos fournisseurs vous facturent, et ce qui reste à payer."
            />
          )}
        </div>
      </div>
    </div>
  );
}
