"use client";

import { useState } from "react";
import { FolderKanban, PackageOpen, ShoppingBag, UserSearch } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SectionNav, type NavSection } from "@/components/layout/section-nav";
import { OrdersSection } from "@/components/orders/orders-section";
import { ProjectsToAssignSection, useProjectsToAssignQuery } from "@/components/projects/projects-to-assign-section";
import { PendingReceiptsSection } from "@/components/purchasing/pending-receipts-section";
import { CandidatesSection, isPendingCandidate } from "@/components/hr/candidates-section";
import { useCandidatesQuery } from "@/hooks/use-employee-file";
import { useOrdersQuery } from "@/hooks/use-orders";
import { usePendingReceiptLinesQuery } from "@/hooks/use-suppliers";
import { useCanManage } from "@/hooks/use-can-create";

/**
 * What is waiting for the office: the orders customers placed, the projects nobody has been
 * handed yet, and the products ordered from suppliers that have not all arrived. The route kept
 * its old name, /commandes, so hidden tabs and plans still match.
 */
export default function ToHandlePage() {
  const canManage = useCanManage();
  const [section, setSection] = useState("commandes");

  // The badges count what is still to do: orders not yet delivered or cancelled, and the
  // projects nobody has been handed.
  const { data: orders } = useOrdersQuery("", "");
  const { data: toAssign } = useProjectsToAssignQuery(canManage);
  const { data: pendingLines } = usePendingReceiptLinesQuery();
  // Same list the section reads, so the badge and the rows never disagree. Managers only, as in RH.
  const { data: candidates } = useCandidatesQuery("", undefined, undefined, canManage);
  const pendingCandidates = (candidates ?? []).filter(isPendingCandidate).length;
  const openOrders = (orders ?? []).filter(
    (order) => order.status === "Recue" || order.status === "EnPreparation" || order.status === "Prete",
  ).length;

  const sections: NavSection[] = [
    { key: "commandes", label: "Commandes clients", icon: ShoppingBag, count: openOrders },
    ...(canManage
      ? [{ key: "projets-a-assigner", label: "Projets à assigner", icon: FolderKanban, count: toAssign?.length ?? 0 }]
      : []),
    { key: "receptions-en-attente", label: "Réceptions en attente", icon: PackageOpen, count: pendingLines?.length ?? 0 },
    ...(canManage ? [{ key: "candidats", label: "Candidats", icon: UserSearch, count: pendingCandidates }] : []),
  ];

  return (
    <div>
      <PageHeader
        title="À traiter"
        description="Les commandes de vos clients, les projets qui attendent une équipe, ce qui doit arriver des fournisseurs et les candidats à qui répondre."
      />

      <div className="flex flex-col gap-4 md:flex-row md:gap-6">
        <SectionNav sections={sections} active={section} onSelect={setSection} label="Sections à traiter" />
        <div className="min-w-0 flex-1">
          {section === "commandes" && <OrdersSection />}
          {section === "projets-a-assigner" && canManage && <ProjectsToAssignSection />}
          {section === "receptions-en-attente" && <PendingReceiptsSection />}
          {section === "candidats" && canManage && <CandidatesSection pendingOnly />}
        </div>
      </div>
    </div>
  );
}
