"use client";

import { use, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BadgeCheck, Building2, ClipboardList, FileText, IdCard, Package, PackageCheck, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { InlineSheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClickableRow } from "@/components/layout/clickable-row";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { SectionNav, type NavSection } from "@/components/layout/section-nav";
import { GoodsReceiptsSection } from "@/components/purchasing/goods-receipts-section";
import { PurchaseOrderSheet } from "@/components/purchasing/purchase-order-sheet";
import { PurchaseOrdersSection } from "@/components/purchasing/purchase-orders-section";
import { SupplierFormSheet } from "@/components/purchasing/supplier-form-sheet";
import { SupplierInvoicesSection } from "@/components/purchasing/supplier-invoices-section";
import { useCanManage } from "@/hooks/use-can-create";
import {
  useGoodsReceiptsQuery,
  useSupplierInvoicesQuery,
  useSupplierProductsQuery,
  useSupplierQuery,
} from "@/hooks/use-suppliers";
import { formatAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";

/** The products of the company that this supplier sells, with their price there. */
function SupplierProductsSection({ supplierId }: { supplierId: string }) {
  const router = useRouter();
  const { data, isLoading, isError, error, refetch } = useSupplierProductsQuery(supplierId);
  const items = data ?? [];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-foreground">Produits de ce fournisseur</h2>
        <p className="text-sm text-muted-foreground">
          Les produits de votre inventaire achetés chez lui. Un produit s&apos;y relie depuis sa fiche, onglet Fournisseurs.
        </p>
      </div>
      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : isError ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Aucun produit relié"
          description="Ouvrez un produit dans l'inventaire et ajoutez ce fournisseur dans son onglet Fournisseurs."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produit</TableHead>
                <TableHead className="hidden sm:table-cell">Code du fournisseur</TableHead>
                <TableHead className="hidden md:table-cell">Délai</TableHead>
                <TableHead className="text-right">Coût</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((product) => (
                <ClickableRow
                  key={product.productId}
                  label={`Ouvrir le produit ${product.title}`}
                  onOpen={() => router.push(`/inventaire/produits/${product.productId}`)}
                >
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-foreground">{product.title}</span>
                      {product.isPreferred && <Badge variant="secondary">Préféré</Badge>}
                    </div>
                    {product.code && <div className="font-mono text-xs text-muted-foreground">{product.code}</div>}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{product.supplierCode ?? "—"}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    {product.leadTimeDays != null ? `${product.leadTimeDays} j` : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {product.cost != null ? formatAmount(product.cost) : "—"}
                    {product.unit && product.cost != null ? ` / ${product.unit}` : ""}
                  </TableCell>
                </ClickableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

/** One supplier's file — Pattern 2, Detail / Record. Reached by pressing their row. */
export default function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: supplier, isLoading, isError } = useSupplierQuery(id);
  const { data: products } = useSupplierProductsQuery(id);
  const { data: invoices } = useSupplierInvoicesQuery({ supplierId: id });
  // Same first page as the Réceptions tab asks for, so the count costs no extra request there.
  const { data: receipts } = useGoodsReceiptsQuery(1, "", { supplierId: id });
  const canManage = useCanManage();
  const [section, setSection] = useState("details");
  const [ordering, setOrdering] = useState(false);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (isError || !supplier) {
    return (
      <EmptyState
        icon={Building2}
        title="Fournisseur introuvable"
        description="Ce fournisseur n'existe plus, ou vous n'y avez pas accès."
        action={
          <Link href="/approvisionnement" className={cn(buttonVariants())}>
            Retour aux fournisseurs
          </Link>
        }
      />
    );
  }

  const sections: NavSection[] = [
    { key: "details", label: "Détails", icon: IdCard },
    { key: "produits", label: "Produits", count: products?.length ?? 0, icon: Package },
    { key: "commandes", label: "Commandes", count: supplier.orderCount, icon: ClipboardList },
    { key: "receptions", label: "Réceptions", count: receipts?.totalCount ?? 0, icon: PackageCheck },
    { key: "factures", label: "Factures", count: invoices?.length ?? 0, icon: FileText },
  ];

  return (
    <div>
      <Link
        href="/approvisionnement"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Fournisseurs & Commandes
      </Link>

      <div className="mb-6 rounded-lg border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {supplier.isActive ? <Badge variant="secondary">Actif</Badge> : <Badge variant="outline">Inactif</Badge>}
              {supplier.isOnVexta && (
                <Badge variant="outline" className="gap-1">
                  <BadgeCheck className="size-3.5" aria-hidden="true" />
                  Sur Vexta
                </Badge>
              )}
              {supplier.openOrderCount > 0 && (
                <Badge variant="outline">
                  {supplier.openOrderCount === 1 ? "1 commande en cours" : `${supplier.openOrderCount} commandes en cours`}
                </Badge>
              )}
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{supplier.name}</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {[supplier.contactName, supplier.phone, supplier.email, supplier.city].filter(Boolean).join(" · ") ||
                "Aucune coordonnée"}
            </p>
          </div>
          {canManage && (
            <Button size="sm" onClick={() => setOrdering(true)}>
              <Plus />
              Nouvelle commande
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4 md:flex-row md:gap-6">
        <SectionNav sections={sections} active={section} onSelect={setSection} label="Sections du fournisseur" />
        <div className="min-w-0 flex-1">
          {section === "details" && (
            <InlineSheet>
              <SupplierFormSheet key={supplier.id} open onOpenChange={() => {}} supplier={supplier} />
            </InlineSheet>
          )}
          {section === "produits" && <SupplierProductsSection supplierId={supplier.id} />}
          {section === "commandes" && <PurchaseOrdersSection supplierId={supplier.id} />}
          {section === "receptions" && <GoodsReceiptsSection supplierId={supplier.id} />}
          {section === "factures" && <SupplierInvoicesSection supplierId={supplier.id} canEdit={canManage} />}
        </div>
      </div>

      {ordering && <PurchaseOrderSheet open onOpenChange={(next) => !next && setOrdering(false)} defaultSupplierId={supplier.id} />}
    </div>
  );
}
