"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { BrandingSettingsCard } from "@/components/admin/branding-settings-card";
import { ColorCard } from "@/components/settings/brand-color-card";
import { usePlatformColorQuery, useBrandingQuery, useSavePlatformColor } from "@/hooks/use-branding";

/** Pattern 5 — Settings / Configuration. */
export default function BrandingPage() {
  const { data, isLoading } = useBrandingQuery();
  const platformColor = usePlatformColorQuery();
  const saveColor = useSavePlatformColor();

  return (
    <div>
      <PageHeader
        title="Apparence"
        description="L'image de marque que voient les visiteurs et les entreprises clientes."
      />

      {isLoading || !data ? (
        <Skeleton className="h-96 w-full max-w-3xl" />
      ) : (
        <div className="max-w-3xl space-y-6">
          <BrandingSettingsCard branding={data} />
          {platformColor.data && (
            <ColorCard
              value={platformColor.data.color}
              pending={saveColor.isPending}
              description="La couleur du site par défaut : les boutons, les liens et les pages publiques. Une entreprise qui choisit la sienne garde la sienne. Visible partout d'ici quelques minutes."
              onSave={async (next) => {
                await saveColor.mutateAsync(next);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
