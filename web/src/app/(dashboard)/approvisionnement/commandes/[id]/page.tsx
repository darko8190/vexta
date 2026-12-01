"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ClipboardList, FileText, IdCard, PackageCheck, Package, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { InlineSheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { SectionNav, type NavSection } from "@/components/layout/section-nav";
import { GoodsReceiptSheet } from "@/components/purchasing/goods-receipt-sheet";
import { GoodsReceiptsSection } from "@/components/purchasing/goods-receipts-section";
import { PurchaseOrderLines } from "@/components/purchasing/purchase-order-lines";
import { deliveryPlaceLabels, PurchaseOrderSheet } from "@/components/purchasing/purchase-order-sheet";
import { SupplierInvoicesSection } from "@/components/purchasing/supplier-invoices-section";
import { useCanManage } from "@/hooks/use-can-create";
import { usePurchaseOrderQuery, useSetPurchaseOrderStatus } from "@/hooks/use-suppliers";
import { ApiError } from "@/lib/api";
import { formatDateOnly } from "@/lib/dates";
import { purchaseOrderStatusBadgeVariant, purchaseOrderStatusLabels } from "@/lib/labels";
import { formatAmount } from "@/lib/money";
import { formatProjectNumber, type PurchaseOrderStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const TABS = ["details", "produits", "reception", "factures"] as const;

/**
 * One order placed with a supplier — Pattern 2, Detail / Record. A new order lands here once
 * created, on Produits, since its lines are what is left to write.
 */
export default function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const asked = useSearchParams().get("onglet");
  const { data, isLoading, isError } = usePurchaseOrderQuery(id);
  const setStatus = useSetPurchaseOrderStatus();
  const canManage = useCanManage();

  const [section, setSection] = useState<string>(TABS.includes(asked as (typeof TABS)[number]) ? asked! : "details");
  const [receiving, setReceiving] = useState(false);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="Commande introuvable"
        description="Cette commande n'existe plus, ou vous n'y avez pas accès."
        action={
          <Link href="/approvisionnement" className={cn(buttonVariants())}>
            Retour aux commandes
          </Link>
        }
      />
    );
  }

  const { order, lines } = data;
  const canReceive = order.status === "Envoyee" || order.status === "PartiellementRecue";

  async function change(next: PurchaseOrderStatus) {
    try {
      await setStatus.mutateAsync({ id, status: next });
      toast.success(next === "Envoyee" ? "Commande envoyée." : "Commande annulée.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de changer le statut.");
    }
  }

  const sections: NavSection[] = [
    { key: "details", label: "Détails", icon: IdCard },
    { key: "produits", label: "Produits", count: lines.length, icon: Package },
    { key: "reception", label: "Réception", count: order.receiptCount, icon: PackageCheck },
    { key: "factures", label: "Factures", count: order.invoiceCount ?? 0, icon: FileText },
  ];

  const address = [order.deliveryLine1, order.deliveryCity, order.deliveryProvince, order.deliveryPostalCode]
    .filter(Boolean)
    .join(", ");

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
            <Badge variant={purchaseOrderStatusBadgeVariant[order.status]}>{purchaseOrderStatusLabels[order.status]}</Badge>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              Commande {order.number}
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              <Link href={`/approvisionnement/fournisseurs/${order.supplierId}`} className="underline-offset-4 hover:underline">
                {order.supplierName}
              </Link>
              {order.clientName && ` · pour ${order.clientName}`}
              {order.projectId && order.projectNumber != null && (
                <>
                  {" · "}
                  <Link href={`/projets/${order.projectId}`} className="underline-offset-4 hover:underline">
                    {formatProjectNumber(order.projectNumber)}
                  </Link>
                </>
              )}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {order.desiredOn ? `Souhaitée le ${formatDateOnly(order.desiredOn)} · ` : ""}
              {deliveryPlaceLabels[order.deliveryPlace ?? "SiegeSocial"]}
              {address ? ` — ${address}` : ""}
            </p>
            <p className="mt-1 text-sm font-medium text-foreground">
              {formatAmount(order.total)}
              {order.expectedSubtotal != null && (
                <span className="font-normal text-muted-foreground"> · attendu {formatAmount(order.expectedSubtotal)}</span>
              )}
            </p>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              {order.status === "Brouillon" && (
                <Button size="sm" disabled={setStatus.isPending} onClick={() => void change("Envoyee")}>
                  <Send />
                  Marquer envoyée
                </Button>
              )}
              {canReceive && (
                <Button size="sm" variant="outline" onClick={() => setReceiving(true)}>
                  <PackageCheck />
                  Noter une réception
                </Button>
              )}
              {order.status !== "Annulee" && order.status !== "Recue" && (
                <Button size="sm" variant="ghost" disabled={setStatus.isPending} onClick={() => void change("Annulee")}>
                  <X />
                  Annuler la commande
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4 md:flex-row md:gap-6">
        <SectionNav sections={sections} active={section} onSelect={setSection} label="Sections de la commande" />
        <div className="min-w-0 flex-1">
          {section === "details" && (
            <InlineSheet>
              <PurchaseOrderSheet key={order.id} open onOpenChange={() => {}} detail={data} />
            </InlineSheet>
          )}
          {section === "produits" && (
            <PurchaseOrderLines key={`${order.id}-${lines.length}-${order.total}`} detail={data} canEdit={canManage} />
          )}
          {section === "reception" && (
            <div className="space-y-3">
              {canManage && canReceive && (
                <div className="flex justify-end">
                  <Button onClick={() => setReceiving(true)}>
                    <PackageCheck />
                    Noter une réception
                  </Button>
                </div>
              )}
              <GoodsReceiptsSection orderId={order.id} />
            </div>
          )}
          {section === "factures" && (
            <SupplierInvoicesSection supplierId={order.supplierId} orderId={order.id} canEdit={canManage} />
          )}
        </div>
      </div>

      {receiving && (
        <GoodsReceiptSheet
          open
          onOpenChange={(next) => !next && setReceiving(false)}
          orderId={order.id}
          orderNumber={order.number}
        />
      )}
    </div>
  );
}
