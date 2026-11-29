"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/layout/page-header";
import { useTermsText, type TermsTextResponse } from "@/hooks/use-terms-text";
import { api, ApiError } from "@/lib/api";

interface Draft {
  title: string;
  /** The paragraphs, one blank line between each. */
  body: string;
}

/**
 * Pattern 3 — Form. The super admin writes the terms of use: a correction keeps the version,
 * a new version makes every company's administrator accept again.
 */
export default function AdminTermsPage() {
  const queryClient = useQueryClient();
  const terms = useTermsText();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);

  // Filled once, from the text in force, after it has loaded.
  useEffect(() => {
    if (drafts !== null || terms.isLoading) return;
    const next = terms.sections.map((section) => ({ title: section.title, body: section.paragraphs.join("\n\n") }));
    Promise.resolve().then(() => setDrafts(next));
  }, [drafts, terms.isLoading, terms.sections]);

  const publish = useMutation({
    mutationFn: (newVersion: boolean) =>
      api.post<TermsTextResponse>("admin/conditions", {
        newVersion,
        sections: (drafts ?? []).map((draft) => ({
          title: draft.title,
          paragraphs: draft.body.split(/\n\s*\n/),
        })),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(["conditions", "texte"], data);
      queryClient.invalidateQueries({ queryKey: ["conditions"] });
    },
  });

  async function submit(newVersion: boolean) {
    try {
      const result = await publish.mutateAsync(newVersion);
      setConfirmNew(false);
      toast.success(
        newVersion
          ? `Version ${result.version} publiée : chaque entreprise devra l'accepter.`
          : `Correction publiée sous la version ${result.version}.`,
      );
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de publier les conditions.");
    }
  }

  function update(index: number, patch: Partial<Draft>) {
    setDrafts((current) => current?.map((draft, i) => (i === index ? { ...draft, ...patch } : draft)) ?? current);
  }

  function move(index: number, by: number) {
    setDrafts((current) => {
      if (!current) return current;
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item);
      return next;
    });
  }

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Conditions d'utilisation"
        description={`Version en vigueur : ${terms.version}, mise à jour le ${terms.updated}. Un paragraphe par bloc, séparés par une ligne vide.`}
      />

      {drafts === null ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <div className="space-y-4">
          {drafts.map((draft, index) => (
            <Card key={index}>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-2">
                  <Input
                    aria-label={`Titre de la section ${index + 1}`}
                    value={draft.title}
                    maxLength={300}
                    placeholder="1. Objet et acceptation"
                    onChange={(event) => update(index, { title: event.target.value })}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Monter la section"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Descendre la section"
                    disabled={index === drafts.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Retirer la section"
                    onClick={() => setDrafts((current) => current?.filter((_, i) => i !== index) ?? current)}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <Textarea
                  aria-label={`Texte de la section ${index + 1}`}
                  rows={Math.min(14, Math.max(4, draft.body.split("\n").length + 1))}
                  value={draft.body}
                  onChange={(event) => update(index, { body: event.target.value })}
                />
              </CardContent>
            </Card>
          ))}

          <Button variant="outline" onClick={() => setDrafts((current) => [...(current ?? []), { title: "", body: "" }])}>
            <Plus />
            Ajouter une section
          </Button>

          <div className="sticky bottom-0 flex flex-col gap-2 border-t border-border bg-background py-4 sm:flex-row sm:justify-end">
            <Button variant="outline" disabled={publish.isPending} onClick={() => void submit(false)}>
              {publish.isPending && !confirmNew && <Spinner />}
              Publier une correction
            </Button>
            <Button disabled={publish.isPending} onClick={() => setConfirmNew(true)}>
              Publier une nouvelle version
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Une correction (une faute, un mot plus clair) garde la version : personne n&apos;a à accepter de nouveau.
            Une nouvelle version demande à l&apos;administrateur de chaque entreprise de l&apos;accepter avant de
            continuer. Faites relire les changements par un avocat.
          </p>
        </div>
      )}

      <AlertDialog open={confirmNew} onOpenChange={setConfirmNew}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publier une nouvelle version ?</AlertDialogTitle>
            <AlertDialogDescription>
              L&apos;administrateur de chaque entreprise devra accepter ces conditions avant de continuer à utiliser
              Vexta. Les acceptations précédentes restent au dossier.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              disabled={publish.isPending}
              onClick={(event) => {
                event.preventDefault();
                void submit(true);
              }}
            >
              {publish.isPending && <Spinner />}
              Publier la version
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
