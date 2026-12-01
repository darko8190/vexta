"use client";

import { useState } from "react";
import { Blocks, ClipboardList, Package, PackageCheck, PackagePlus, ShoppingCart, Warehouse, Wrench } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SectionNav, type NavSection } from "@/components/layout/section-nav";
import { ProductsSection } from "@/components/products/products-section";
import { AssembliesSection } from "@/components/assemblies/assemblies-section";
import { useAssembliesQuery } from "@/hooks/use-assemblies";
import { SectionPlaceholder } from "@/components/projects/detail/section-placeholder";
import { useProductCountQuery, useProductsToReorderQuery, useTrackedProductCountQuery } from "@/hooks/use-products";
import { TrackedProductsSection } from "@/components/products/tracked-products-section";
import { ReorderSection } from "@/components/products/reorder-section";
import { EquipmentSection } from "@/components/equipment/equipment-section";
import { useEquipmentListQuery } from "@/hooks/use-equipment";
import { WarehousesSection } from "@/components/inventory/warehouses-section";
import { useWarehousesQuery } from "@/hooks/use-warehouses";

/**
 * Pattern 1 — List / Index, with the record type chosen from the rail.
 *
 * Produits holds real records; the other four are in place and empty, because the structure is
 * what says what inventory will hold and each one gets its records the way this one got its.
 * Nothing in them pretends to store anything yet.
 */
export default function InventoryPage() {
  // ?section=assemblages&id= from a project's assembly line.
  const [linkedAssembly] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("id"),
  );
  const [section, setSection] = useState(() =>
    typeof window === "undefined" ? "produits" : (new URLSearchParams(window.location.search).get("section") ?? "produits"),
  );
  const { data: assemblies } = useAssembliesQuery();
  const { data: productCount } = useProductCountQuery();
  const { data: toReorder } = useProductsToReorderQuery();
  const { data: trackedCount } = useTrackedProductCountQuery();
  const { data: equipment } = useEquipmentListQuery(1, "");
  const { data: warehouses } = useWarehousesQuery();

  const sections: NavSection[] = [
    { key: "produits", label: "Produits", count: productCount ?? 0, icon: Package },
    { key: "a-commander", label: "Produits à commander", count: toReorder?.length ?? 0, icon: PackagePlus },
    { key: "equipements", label: "Équipements", count: equipment?.totalCount ?? 0, icon: Wrench },
    { key: "entrepot", label: "Entrepôts", count: warehouses?.length ?? 0, icon: Warehouse },
    { key: "assemblages", label: "Assemblages", count: assemblies?.length ?? 0, icon: Blocks },
    { key: "suivis", label: "Suivis d'inventaires", count: trackedCount ?? 0, icon: ClipboardList },
    // The two histories sit last and in this order on purpose: an order is placed before
    // the delivery that answers it, so reading down the rail follows what happened.
    { key: "historique-commandes", label: "Historique de commandes", count: 0, icon: ShoppingCart },
    { key: "historique-receptions", label: "Historique de réceptions", count: 0, icon: PackageCheck },
  ];

  return (
    <div>
      <PageHeader
        title="Inventaire"
        description="Vos produits, vos équipements et ce qui entre et sort de l'entrepôt."
      />

      <div className="flex flex-col gap-4 md:flex-row md:gap-6">
        <SectionNav
          sections={sections}
          active={section}
          onSelect={setSection}
          label="Sections de l'inventaire"
        />

        <div className="min-w-0 flex-1">
          {section === "produits" && <ProductsSection />}
          {section === "a-commander" && <ReorderSection />}
          {section === "equipements" && <EquipmentSection embedded />}
          {section === "entrepot" && <WarehousesSection />}
          {section === "assemblages" && <AssembliesSection openId={linkedAssembly} />}
          {section === "suivis" && <TrackedProductsSection />}
          {section === "historique-commandes" && (
            <SectionPlaceholder
              icon={ShoppingCart}
              title="Historique de commandes"
              description="Chaque ligne commandée, toutes commandes confondues : le produit, la quantité et la commande dont elle vient."
            />
          )}
          {section === "historique-receptions" && (
            <SectionPlaceholder
              icon={PackageCheck}
              title="Historique de réceptions"
              description="Chaque ligne reçue, toutes réceptions confondues : ce qui est entré, quand, et sur quelle commande."
            />
          )}
        </div>
      </div>
    </div>
  );
}
