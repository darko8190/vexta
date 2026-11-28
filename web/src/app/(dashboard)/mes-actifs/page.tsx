"use client";

import { Car } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { PageHeader } from "@/components/layout/page-header";
import { useMyAssetsQuery, type MyAsset } from "@/hooks/use-personal-profile";
import { formatDateOnly, formatMoment } from "@/lib/dates";
import { projectStatusBadgeVariant, projectStatusLabels } from "@/lib/labels";

/**
 * What this person owns that the companies of Vexta work on — the car at the garage, the house
 * at the contractor — with the maintenance coming up and the work already done.
 *
 * Pattern: List / Index. Reading only: the record is the company's.
 */
export default function MyAssetsPage() {
  const { data, isLoading, isError, error, refetch } = useMyAssetsQuery();
  const assets = data ?? [];

  return (
    <div>
      <PageHeader
        title="Mes actifs"
        description="Ce que les entreprises de Vexta entretiennent pour vous : véhicules, bâtiments, équipements."
      />

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : isError ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : assets.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <EmptyState
              icon={Car}
              title="Aucun actif"
              description="Quand une entreprise inscrit à votre dossier un véhicule, un bâtiment ou un équipement, il apparaît ici."
            />
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {assets.map((asset) => (
            <AssetCard key={asset.id} asset={asset} />
          ))}
        </ul>
      )}
    </div>
  );
}

function AssetCard({ asset }: { asset: MyAsset }) {
  const facts = [
    { label: "Type", value: asset.typeName },
    { label: "Numéro de série", value: asset.serialNumber },
    { label: "Référence", value: asset.reference },
    { label: "Utilisation", value: asset.usage != null ? `${asset.usage} ${asset.usageUnit ?? ""}`.trim() : null },
    { label: "Adresse", value: asset.address },
  ].filter((fact) => fact.value);

  return (
    <li className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-foreground">{asset.label}</p>
          <p className="text-sm text-muted-foreground">
            {asset.designation !== asset.label ? `${asset.designation} · ` : ""}
            {asset.companyName}
          </p>
        </div>
        {!asset.isActive && <Badge variant="outline">Inactif</Badge>}
      </div>

      {facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label} className="flex gap-2">
              <dt className="text-muted-foreground">{fact.label} :</dt>
              <dd className="min-w-0 truncate text-foreground">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {asset.maintenances.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Entretiens prévus</p>
          <ul className="mt-1 space-y-1 text-sm">
            {asset.maintenances.map((maintenance) => (
              <li key={`${maintenance.label}-${maintenance.nextDue}`} className="flex justify-between gap-2">
                <span>{maintenance.label}</span>
                <span className="tabular-nums text-muted-foreground">{formatDateOnly(maintenance.nextDue)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {asset.projects.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Travaux</p>
          <ul className="mt-1 space-y-1 text-sm">
            {asset.projects.slice(0, 5).map((project) => (
              <li key={project.number} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  {project.number}
                  {project.description ? ` — ${project.description}` : ""}
                  <span className="text-muted-foreground"> · {formatMoment(project.createdAt)}</span>
                </span>
                <Badge variant={projectStatusBadgeVariant[project.status]}>{projectStatusLabels[project.status]}</Badge>
              </li>
            ))}
          </ul>
        </div>
      )}

      {asset.notes && <p className="mt-3 text-sm text-muted-foreground">{asset.notes}</p>}
    </li>
  );
}
