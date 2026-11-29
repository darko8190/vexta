"use client";

import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, ImageIcon, ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { useCompanyProfileQuery } from "@/hooks/use-company";
import { useMediaUrl, useUploadMedia } from "@/hooks/use-media";
import { usePublicPageQuery } from "@/hooks/use-public-page";
import { api, ApiError } from "@/lib/api";
import { employmentTypeLabels } from "@/lib/labels";
import type { JobPosting } from "@/lib/types";

function useSetJobImage(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mediaAssetId: string | null) =>
      api.put<JobPosting>(`offres-emplois/${jobId}/image`, { mediaAssetId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["offres-emplois"] });
      void queryClient.invalidateQueries({ queryKey: ["company", "public-page"] });
    },
  });
}

/**
 * The posting's picture and what its link looks like once shared on a social network: the
 * picture, the title and the first lines, the way Facebook and LinkedIn draw a shared page.
 */
export function JobPostingShare({ job }: { job: JobPosting }) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadMedia();
  const setImage = useSetJobImage(job.id);
  const { data: imageUrl, isLoading: imageLoading } = useMediaUrl(job.imageMediaAssetId);
  const { data: company } = useCompanyProfileQuery();
  const { data: page } = usePublicPageQuery();

  const busy = upload.isPending || setImage.isPending;
  const link =
    company && typeof window !== "undefined"
      ? `${window.location.origin}/e/${company.slug}?offre=${job.id}`
      : "";
  const host = typeof window !== "undefined" ? window.location.host.toUpperCase() : "VEXTA.CA";
  const title = company ? `${job.title} — ${company.name}` : job.title;
  const excerpt =
    job.description?.trim().slice(0, 200) || (company ? `${company.name} embauche.` : "");
  const meta = [employmentTypeLabels[job.employmentType], job.location, job.compensation]
    .filter(Boolean)
    .join(" · ");

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Choisissez une image (JPG, PNG ou WebP).");
      return;
    }
    try {
      const asset = await upload.mutateAsync(file);
      await setImage.mutateAsync(asset.id);
      toast.success("Image ajoutée à l'offre.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d'ajouter cette image.");
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  async function removeImage() {
    try {
      await setImage.mutateAsync(null);
      toast.success("Image retirée.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de retirer l'image.");
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Lien copié.");
    } catch {
      toast.error("Copiez le lien à la main : " + link);
    }
  }

  const picture = imageLoading ? (
    <Skeleton className="aspect-[1.91/1] w-full rounded-none" />
  ) : imageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- a signed link from storage
    <img src={imageUrl} alt="" className="aspect-[1.91/1] w-full object-cover" />
  ) : (
    <div className="flex aspect-[1.91/1] w-full items-center justify-center bg-muted text-muted-foreground">
      <ImageIcon className="size-8" aria-hidden="true" />
    </div>
  );

  return (
    <div className="grid max-w-5xl gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Image de l&apos;offre</CardTitle>
          <CardDescription>
            Affichée en haut de l&apos;offre sur votre page publique, et quand le lien est partagé.
            Idéalement 1200 × 630 pixels.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="overflow-hidden rounded-lg border border-border">{picture}</div>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => void onFile(event.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? <Spinner /> : <ImagePlus />}
              {job.imageMediaAssetId ? "Remplacer l'image" : "Ajouter une image"}
            </Button>
            {job.imageMediaAssetId && (
              <Button variant="ghost" disabled={busy} onClick={() => void removeImage()}>
                <Trash2 />
                Retirer
              </Button>
            )}
          </div>
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-sm font-medium text-foreground">Lien à partager</p>
            <div className="flex gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs">{link}</code>
              <Button variant="outline" size="sm" onClick={() => void copyLink()} disabled={!link}>
                <Copy />
                Copier
              </Button>
            </div>
            {page && !page.isPublished && (
              <p className="text-sm text-destructive">
                Votre page publique n&apos;est pas publiée : le lien ne s&apos;ouvrira pas encore.
              </p>
            )}
            {job.status !== "Publiee" && (
              <p className="text-sm text-muted-foreground">
                Cette offre n&apos;est pas publiée : elle n&apos;apparaît pas sur la page.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <a
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Partager sur Facebook
              </a>
              <a
                href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link)}`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Partager sur LinkedIn
              </a>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Aperçu sur les réseaux sociaux</CardTitle>
          <CardDescription>Ce que vos abonnés verront quand le lien sera publié.</CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsTabs
            nested
            tabs={[
              {
                value: "facebook",
                label: "Facebook",
                content: (
                  <div className="overflow-hidden rounded-lg border border-border bg-card">
                    <div className="flex items-center gap-2 p-3">
                      <CompanyAvatar name={company?.name} logo={company ? logoUrl(company) : null} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{company?.name}</p>
                        <p className="text-xs text-muted-foreground">À l&apos;instant · Public</p>
                      </div>
                    </div>
                    <p className="px-3 pb-3 text-sm text-foreground">
                      Nous embauchons ! {job.title}
                      {job.location ? ` à ${job.location}` : ""}. Postulez ici 👇
                    </p>
                    {picture}
                    <div className="bg-muted/60 px-3 py-2">
                      <p className="text-xs uppercase text-muted-foreground">{host}</p>
                      <p className="line-clamp-2 text-sm font-semibold text-foreground">{title}</p>
                      <p className="line-clamp-1 text-xs text-muted-foreground">{excerpt}</p>
                    </div>
                  </div>
                ),
              },
              {
                value: "linkedin",
                label: "LinkedIn",
                content: (
                  <div className="overflow-hidden rounded-lg border border-border bg-card">
                    <div className="flex items-center gap-2 p-3">
                      <CompanyAvatar name={company?.name} logo={company ? logoUrl(company) : null} square />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{company?.name}</p>
                        <p className="text-xs text-muted-foreground">Maintenant</p>
                      </div>
                    </div>
                    <p className="px-3 pb-3 text-sm text-foreground">
                      Nous recrutons : {job.title}. {meta}
                    </p>
                    {picture}
                    <div className="border-t border-border px-3 py-2">
                      <p className="line-clamp-2 text-sm font-semibold text-foreground">{title}</p>
                      <p className="text-xs text-muted-foreground">{host.toLowerCase()}</p>
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function logoUrl(company: { id: string; logoETag: string | null }) {
  return company.logoETag ? `/api/company/${company.id}/logo?v=${company.logoETag}` : null;
}

function CompanyAvatar({ name, logo, square = false }: { name?: string; logo: string | null; square?: boolean }) {
  const shape = square ? "rounded-md" : "rounded-full";
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element -- the company's logo route
    return <img src={logo} alt="" className={`size-10 shrink-0 object-cover ${shape}`} />;
  }
  return (
    <div className={`flex size-10 shrink-0 items-center justify-center bg-primary text-sm font-semibold text-primary-foreground ${shape}`}>
      {(name ?? "?").slice(0, 1).toUpperCase()}
    </div>
  );
}
