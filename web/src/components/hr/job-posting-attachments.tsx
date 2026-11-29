"use client";

import { useRef } from "react";
import { FileText, Paperclip, Plus, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useCreateForm, useFormsQuery } from "@/hooks/use-forms";
import {
  useAddJobPostingDocument,
  useRemoveJobPostingDocument,
  useUpdateJobPostingDocument,
} from "@/hooks/use-job-postings";
import { Checkbox } from "@/components/ui/checkbox";
import { MAX_UPLOAD_BYTES, useUploadMedia } from "@/hooks/use-media";
import { ApiError } from "@/lib/api";
import type { JobPosting } from "@/lib/types";

/** The option that means "no form": a Select cannot hold an empty string as a value. */
const NO_FORM = "aucun";

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

/**
 * Which form an applicant fills.
 *
 * Only published forms are offered. A draft attached here would put a Postuler button on a
 * public page that leads to nothing, and the person who built the form is often not the person
 * writing the posting -- so the two screens cannot be relied on to agree.
 */
export function JobFormPicker({
  value,
  onChange,
  jobTitle,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  /** Names the new form when one is created from here. */
  jobTitle?: string;
}) {
  const { data: forms, isLoading } = useFormsQuery();
  const createForm = useCreateForm();

  // A published form, attached at once, opened in a new tab to write its questions; the
  // posting being typed stays where it is.
  async function create() {
    try {
      const created = await createForm.mutateAsync({
        title: `Candidature${jobTitle?.trim() ? ` — ${jobTitle.trim()}` : ""}`,
        description: null,
        successMessage: "Merci, votre candidature est envoyée.",
        kind: "Defaut",
        isPublished: true,
        showOnPublicPage: false,
        sortOrder: 0,
      });
      onChange(created.form.id);
      window.open(`/outils/formulaires/${created.form.id}`, "_blank", "noopener");
      toast.success("Formulaire créé et attaché. Ajoutez-y vos questions dans l'onglet ouvert.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de créer le formulaire.");
    }
  }
  const published = (forms ?? []).filter((form) => form.isPublished);

  // An already-attached form that has since been unpublished still has to be shown, or the
  // field would silently read "Aucun" while the posting still points at it.
  const attached = (forms ?? []).find((form) => form.id === value);
  const offered = attached && !attached.isPublished ? [attached, ...published] : published;

  return (
    <Field>
      <FieldLabel htmlFor="job-form">Formulaire de candidature</FieldLabel>
      <Select
        value={value ?? NO_FORM}
        onValueChange={(next) => onChange(next === NO_FORM ? null : next)}
      >
        <SelectTrigger id="job-form" className="w-full">
          <SelectValue placeholder={isLoading ? "Chargement…" : "Aucun"} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_FORM}>Aucun — dire seulement où écrire</SelectItem>
          {offered.map((form) => (
            <SelectItem key={form.id} value={form.id}>
              {form.title}
              {!form.isPublished && " (brouillon)"}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => void create()}
        disabled={createForm.isPending}
      >
        {createForm.isPending ? <Spinner /> : <Plus />}
        Créer un formulaire
      </Button>

      {attached && !attached.isPublished ? (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertDescription>
            Ce formulaire est un brouillon. L&apos;offre n&apos;affichera pas de bouton Postuler
            tant qu&apos;il n&apos;est pas publié.
          </AlertDescription>
        </Alert>
      ) : published.length === 0 && !isLoading ? (
        <FieldDescription>
          Aucun formulaire publié. Construisez-en un dans Formulaires, puis revenez l&apos;attacher
          ici.
        </FieldDescription>
      ) : (
        <FieldDescription>
          Avec un formulaire, la page publique affiche un bouton Postuler et chaque réponse crée
          une fiche candidat.
        </FieldDescription>
      )}
    </Field>
  );
}

/** A file chosen in the new-posting form, hung on the posting once it is saved. */
export interface PendingJobDocument {
  mediaAssetId: string;
  fileName: string;
  sizeBytes: number;
  isPublic: boolean;
  requiresAcceptance: boolean;
}

/**
 * The files hung on a posting: the job description as a PDF, a contract to accept.
 *
 * On a saved posting each change saves itself. On a new one the files are uploaded at once and
 * kept in `pending`, for the form to hang on the posting right after creating it.
 */
export function JobDocumentsField({
  job,
  pending,
  onPendingChange,
}: {
  job?: JobPosting;
  pending?: PendingJobDocument[];
  onPendingChange?: (next: PendingJobDocument[]) => void;
}) {
  const add = useAddJobPostingDocument();
  const update = useUpdateJobPostingDocument();
  const remove = useRemoveJobPostingDocument();
  const upload = useUploadMedia();
  const fileInput = useRef<HTMLInputElement>(null);

  const busy = add.isPending || remove.isPending || upload.isPending || update.isPending;

  const rows = job
    ? job.documents.map((document) => ({
        key: document.id,
        name: document.label ?? document.fileName,
        sizeBytes: document.sizeBytes,
        isPublic: document.isPublic ?? true,
        requiresAcceptance: document.requiresAcceptance ?? false,
        label: document.label,
      }))
    : (pending ?? []).map((document) => ({
        key: document.mediaAssetId,
        name: document.fileName,
        sizeBytes: document.sizeBytes,
        isPublic: document.isPublic,
        requiresAcceptance: document.requiresAcceptance,
        label: null as string | null,
      }));

  async function onPick(files: FileList) {
    let next = [...(pending ?? [])];
    for (const file of Array.from(files)) {
      if (file.size > MAX_UPLOAD_BYTES) {
        toast.error(`${file.name} dépasse la taille permise.`);
        continue;
      }

      try {
        const asset = await upload.mutateAsync(file);
        if (job) {
          await add.mutateAsync({ id: job.id, mediaAssetId: asset.id, label: null });
        } else {
          next = [
            ...next,
            { mediaAssetId: asset.id, fileName: file.name, sizeBytes: file.size, isPublic: true, requiresAcceptance: false },
          ];
          onPendingChange?.(next);
        }
      } catch (error) {
        toast.error(
          error instanceof ApiError || error instanceof Error
            ? error.message
            : `Impossible de joindre ${file.name}.`,
        );
      }
    }
  }

  async function onToggle(key: string, patch: { isPublic?: boolean; requiresAcceptance?: boolean }) {
    const row = rows.find((item) => item.key === key);
    if (!row) return;
    let isPublic = patch.isPublic ?? row.isPublic;
    const requiresAcceptance = patch.requiresAcceptance ?? row.requiresAcceptance;
    // A document to accept has to be readable by the applicant.
    if (requiresAcceptance) isPublic = true;

    if (!job) {
      onPendingChange?.(
        (pending ?? []).map((item) => (item.mediaAssetId === key ? { ...item, isPublic, requiresAcceptance } : item)),
      );
      return;
    }
    try {
      await update.mutateAsync({ id: job.id, documentId: key, label: row.label, isPublic, requiresAcceptance });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de modifier ce document.");
    }
  }

  async function onRemove(key: string) {
    if (!job) {
      onPendingChange?.((pending ?? []).filter((item) => item.mediaAssetId !== key));
      return;
    }
    try {
      await remove.mutateAsync({ id: job.id, documentId: key });
      toast.success("Document retiré de l'offre.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de retirer ce document.");
    }
  }

  return (
    <Field>
      <FieldLabel>Documents et images</FieldLabel>

      {rows.length > 0 && (
        <ul className="grid gap-2">
          {rows.map((row) => (
            <li key={row.key} className="rounded-lg border border-border px-3 py-2">
              <div className="flex items-center gap-3">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-foreground">{row.name}</p>
                  <p className="text-xs text-muted-foreground">{fileSize(row.sizeBytes)}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={busy}
                  onClick={() => void onRemove(row.key)}
                  aria-label={`Retirer ${row.name}`}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <div className="mt-2 flex flex-col gap-1.5 pl-7 sm:flex-row sm:gap-4">
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    checked={row.isPublic}
                    disabled={busy || row.requiresAcceptance}
                    onCheckedChange={(checked) => void onToggle(row.key, { isPublic: checked === true })}
                  />
                  Visible sur l&apos;offre publique
                </label>
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    checked={row.requiresAcceptance}
                    disabled={busy}
                    onCheckedChange={(checked) => void onToggle(row.key, { requiresAcceptance: checked === true })}
                  />
                  À lire et accepter avant de postuler
                </label>
              </div>
            </li>
          ))}
        </ul>
      )}

      <input
        ref={fileInput}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          if (event.target.files?.length) void onPick(event.target.files);
          // Cleared so choosing the same file twice in a row still fires a change.
          event.target.value = "";
        }}
      />

      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => fileInput.current?.click()}
        className="w-fit"
      >
        {busy ? <Spinner /> : <Paperclip className="size-4" />}
        Joindre un fichier
      </Button>

      <FieldDescription>
        Une description de poste, un contrat, une politique. Douze au maximum. Un document à accepter est montré au
        candidat, qui doit le cocher avant d&apos;envoyer sa candidature.
      </FieldDescription>
    </Field>
  );
}
