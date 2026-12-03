"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Briefcase, CalendarClock, Mail, Paperclip, Pencil, Phone, Plus, Trash2, Upload, UserPlus, UserSearch, UserX } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { PdfViewer } from "@/components/layout/pdf-viewer";
import { SearchInput } from "@/components/layout/search-input";
import {
  useCandidatesQuery,
  useDeleteCandidate,
  useHireCandidate,
  useSaveCandidate,
} from "@/hooks/use-employee-file";
import { useMediaLink, useMediaUrl, useUploadMedia } from "@/hooks/use-media";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { api, ApiError } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { candidateStatusBadgeVariant, candidateStatusLabels } from "@/lib/labels";
import { formatDateOnly, todayIso } from "@/lib/dates";
import { ex } from "@/lib/placeholders";
import { useJobPostingsQuery } from "@/hooks/use-job-postings";
import type { Candidate, CandidateStatus } from "@/lib/types";
import { rowOpenClassName, rowOpenProps } from "@/components/layout/row-open";
import { cn } from "@/lib/utils";

/** Embauché is never chosen: it is what hiring does, and offering it would make it a claim. */
const choosableStatuses: CandidateStatus[] = ["Nouveau", "Entrevue", "Offre", "Refuse", "Retire"];

/** The value the "no posting" row carries: a Select cannot hold null as an item value. */
const NO_POSTING = "aucune";

function CandidateFormSheet({
  open,
  onOpenChange,
  candidate,
  defaultJobPostingId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  candidate?: Candidate;
  /** Pre-selected when the sheet was opened from one posting's own list. */
  defaultJobPostingId?: string;
}) {
  const isEditing = Boolean(candidate);
  const save = useSaveCandidate();
  const upload = useUploadMedia();

  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  const [firstName, setFirstName] = useState(candidate?.firstName ?? "");
  const [lastName, setLastName] = useState(candidate?.lastName ?? "");
  const [email, setEmail] = useState(candidate?.email ?? "");
  const [phone, setPhone] = useState(candidate?.phone ?? "");
  const [jobTitle, setJobTitle] = useState(candidate?.desiredJobTitle ?? "");
  const [source, setSource] = useState(candidate?.source ?? "");
  const [status, setStatus] = useState<CandidateStatus>(candidate?.status ?? "Nouveau");
  const [appliedOn, setAppliedOn] = useState(candidate?.appliedOn ?? todayIso());
  const [notes, setNotes] = useState(candidate?.notes ?? "");
  const [jobPostingId, setJobPostingId] = useState(
    candidate?.jobPostingId ?? defaultJobPostingId ?? NO_POSTING,
  );

  // Only the postings still worth attaching somebody to. A filled position keeps the
  // applications it already drew, but a new CV does not belong on it.
  const { data: postings } = useJobPostingsQuery();
  const openPostings = (postings ?? []).filter(
    (posting) =>
      posting.status === "Publiee" ||
      posting.status === "Brouillon" ||
      posting.id === candidate?.jobPostingId,
  );

  async function onSubmit() {
    if (!firstName.trim() || !lastName.trim()) {
      toast.error("Le prénom et le nom sont obligatoires.");
      return;
    }

    try {
      const resumeId = file ? (await upload.mutateAsync(file)).id : candidate?.resumeMediaAssetId ?? null;

      await save.mutateAsync({
        id: candidate?.id ?? null,
        values: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
          desiredJobTitle: jobTitle.trim() || null,
          source: source.trim() || null,
          status,
          appliedOn: appliedOn || null,
          resumeMediaAssetId: resumeId,
          notes: notes.trim() || null,
          jobPostingId: jobPostingId === NO_POSTING ? null : jobPostingId,
        },
      });

      toast.success(isEditing ? "Candidat mis à jour." : "Candidat ajouté.");
      onOpenChange(false);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Impossible d'enregistrer ce candidat.",
      );
    }
  }

  const busy = save.isPending || upload.isPending;
  const hired = Boolean(candidate?.employeeId);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{isEditing ? "Modifier le candidat" : "Nouveau candidat"}</SheetTitle>
          <SheetDescription>
            Quelqu&apos;un qui a postulé. Ce n&apos;est pas encore un employé : il ne compte pas
            dans vos accès.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="candidate-first">
                  Prénom
                  <RequiredMark />
                </FieldLabel>
                <Input
                  id="candidate-first"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  placeholder={ex("Marc")}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="candidate-last">
                  Nom
                  <RequiredMark />
                </FieldLabel>
                <Input
                  id="candidate-last"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  placeholder={ex("Tremblay")}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="candidate-email">Courriel</FieldLabel>
                <Input
                  id="candidate-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={ex("marc.tremblay@courriel.ca")}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="candidate-phone">Téléphone</FieldLabel>
                <Input
                  id="candidate-phone"
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder={ex("418 555-0100")}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="candidate-job">Poste visé</FieldLabel>
                <Input
                  id="candidate-job"
                  value={jobTitle}
                  onChange={(event) => setJobTitle(event.target.value)}
                  placeholder={ex("Charpentier-menuisier")}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="candidate-source">Provenance</FieldLabel>
                <Input
                  id="candidate-source"
                  value={source}
                  onChange={(event) => setSource(event.target.value)}
                  placeholder={ex("Référé par Marc")}
                />
              </Field>
            </div>

            {openPostings.length > 0 && (
              <Field>
                <FieldLabel htmlFor="candidate-posting">Offre d&apos;emploi</FieldLabel>
                <Select
                  value={jobPostingId}
                  onValueChange={(value) => setJobPostingId(value ?? NO_POSTING)}
                >
                  <SelectTrigger id="candidate-posting" className="w-full">
                    <SelectValue>
                      {(value: string) =>
                        value === NO_POSTING
                          ? "Candidature spontanée"
                          : openPostings.find((posting) => posting.id === value)?.title ??
                            "Candidature spontanée"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_POSTING}>Candidature spontanée</SelectItem>
                    {openPostings.map((posting) => (
                      <SelectItem key={posting.id} value={posting.id}>
                        {posting.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  Ce qui permet de savoir combien de personnes une offre a vraiment attirées.
                </FieldDescription>
              </Field>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="candidate-status">État</FieldLabel>
                <Select
                  value={status}
                  disabled={hired}
                  onValueChange={(value) => setStatus((value ?? "Nouveau") as CandidateStatus)}
                >
                  <SelectTrigger id="candidate-status" className="w-full">
                    <SelectValue>{(value: CandidateStatus) => candidateStatusLabels[value]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {choosableStatuses.map((value) => (
                      <SelectItem key={value} value={value}>
                        {candidateStatusLabels[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {hired && <FieldDescription>Déjà embauché : l&apos;état ne change plus.</FieldDescription>}
              </Field>

              <Field>
                <FieldLabel htmlFor="candidate-applied">Date de candidature</FieldLabel>
                <Input
                  id="candidate-applied"
                  type="date"
                  value={appliedOn}
                  onChange={(event) => setAppliedOn(event.target.value)}
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="candidate-resume">CV</FieldLabel>
              <input
                ref={fileInput}
                id="candidate-resume"
                type="file"
                className="sr-only"
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  event.target.value = "";
                }}
              />
              <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
                <Upload />
                {file || candidate?.resumeFileName ? "Changer le CV" : "Joindre un CV"}
              </Button>
              <FieldDescription>
                {file
                  ? file.name
                  : candidate?.resumeFileName
                    ? `${candidate.resumeFileName} est au dossier.`
                    : "Facultatif. Beaucoup de gens postulent au téléphone."}
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="candidate-notes">Notes</FieldLabel>
              <Textarea
                id="candidate-notes"
                rows={4}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={ex("Dix ans en coffrage. Disponible en mai.")}
              />
            </Field>
          </FieldGroup>
        </div>

        <SheetFooter>
          <Button type="button" onClick={onSubmit} disabled={busy}>
            {busy && <Spinner />}
            {isEditing ? "Enregistrer" : "Ajouter le candidat"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** The message the other applicants get, filled in for each by the server. */
const OTHERS_SUBJECT = "Votre candidature — {poste}";
const OTHERS_MESSAGE = `Bonjour {prénom},

Merci de l'intérêt que vous avez porté au poste de {poste} et du temps que vous avez pris pour postuler.

Le poste a maintenant été pourvu. Nous conservons votre candidature et n'hésiterons pas à vous écrire si une autre occasion se présente.

Bonne continuation,
{entreprise}`;

type HireStep = "embaucher" | "offre" | "aviser";

/**
 * Hiring, then what follows from it. Creates the employee on file, with no access and no seat
 * spent — deciding to hire somebody and deciding to give them a login are two decisions, often
 * made by two people on two different days.
 *
 * When the person answered a posting, two questions come after: take the posting down? And
 * if so, and others applied to it, write to them — with a message ready to send that can be
 * changed first.
 */
function HireDialog({
  candidate,
  onOpenChange,
}: {
  candidate: Candidate | undefined;
  onOpenChange: (open: boolean) => void;
}) {
  const hire = useHireCandidate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState(candidate?.email ?? "");
  const [jobTitle, setJobTitle] = useState(candidate?.desiredJobTitle ?? "");
  const [step, setStep] = useState<HireStep>("embaucher");
  const [others, setOthers] = useState<Candidate[]>([]);
  const [subject, setSubject] = useState(OTHERS_SUBJECT);
  const [message, setMessage] = useState(OTHERS_MESSAGE);
  const [busy, setBusy] = useState(false);
  const name = `${candidate?.firstName ?? ""} ${candidate?.lastName ?? ""}`.trim();

  async function onConfirm() {
    if (!candidate) return;

    if (!email.trim()) {
      toast.error("Un courriel est obligatoire.");
      return;
    }

    try {
      await hire.mutateAsync({ id: candidate.id, values: { email: email.trim(), jobTitle: jobTitle.trim() || null } });
      toast.success("Fiche d'employé créée. L'accès se donne depuis sa fiche, quand vous voudrez.");
      if (candidate.jobPostingId) setStep("offre");
      else onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'embaucher ce candidat.");
    }
  }

  async function closeOffer() {
    if (!candidate?.jobPostingId) return;
    setBusy(true);
    try {
      await api.post(`candidats/${candidate.id}/retirer-offre`, {});
      void queryClient.invalidateQueries({ queryKey: ["rh"] });
      void queryClient.invalidateQueries({ queryKey: ["hr"] });
      void queryClient.invalidateQueries({ queryKey: ["offres-emplois"] });
      void queryClient.invalidateQueries({ queryKey: ["company", "public-page"] });
      toast.success("Offre retirée : elle est marquée pourvue et n'est plus sur votre page.");
      const applicants = await api.get<Candidate[]>(`candidats?offre=${candidate.jobPostingId}`);
      const waiting = applicants.filter(
        (other) =>
          other.id !== candidate.id &&
          !other.employeeId &&
          other.status !== "Embauche" &&
          other.status !== "Refuse" &&
          Boolean(other.email),
      );
      if (waiting.length > 0) {
        setOthers(waiting);
        setStep("aviser");
      } else {
        onOpenChange(false);
      }
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de retirer l'offre.");
    } finally {
      setBusy(false);
    }
  }

  async function notifyOthers() {
    if (!candidate) return;
    if (!subject.trim() || !message.trim()) {
      toast.error("Le sujet et le message sont obligatoires.");
      return;
    }
    setBusy(true);
    try {
      const result = await api.post<{ sent: number; failed: number }>(`candidats/${candidate.id}/aviser-autres`, {
        subject: subject.trim(),
        message,
      });
      void queryClient.invalidateQueries({ queryKey: ["rh"] });
      if (result.failed > 0) {
        toast.warning(`${result.sent} courriel(s) envoyé(s), ${result.failed} refusé(s) par le service d'envoi.`);
      } else {
        toast.success(result.sent === 1 ? "Courriel envoyé à l'autre candidat." : `Courriel envoyé aux ${result.sent} autres candidats.`);
      }
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Les courriels n'ont pas pu être envoyés.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={Boolean(candidate)} onOpenChange={onOpenChange}>
      <DialogContent className={step === "aviser" ? "sm:max-w-lg" : undefined}>
        {step === "embaucher" && (
          <>
            <DialogHeader>
              <DialogTitle>Engager {name}</DialogTitle>
              <DialogDescription>
                Une fiche d&apos;employé est créée au dossier. Aucun accès n&apos;est donné et aucune
                licence n&apos;est consommée.
              </DialogDescription>
            </DialogHeader>

            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="hire-email">
                  Courriel
                  <RequiredMark />
                </FieldLabel>
                <Input
                  id="hire-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={ex("marc.tremblay@courriel.ca")}
                />
                <FieldDescription>
                  C&apos;est l&apos;identifiant si vous lui donnez un accès plus tard.
                </FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor="hire-job">Poste</FieldLabel>
                <Input
                  id="hire-job"
                  value={jobTitle}
                  onChange={(event) => setJobTitle(event.target.value)}
                  placeholder={ex("Charpentier-menuisier")}
                />
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button onClick={onConfirm} disabled={hire.isPending}>
                {hire.isPending && <Spinner />}
                Engager l&apos;employé
              </Button>
              <DialogClose render={<Button type="button" variant="outline" />}>Annuler</DialogClose>
            </DialogFooter>
          </>
        )}

        {step === "offre" && (
          <>
            <DialogHeader>
              <DialogTitle>Retirer l&apos;offre ?</DialogTitle>
              <DialogDescription>
                {name} est engagé. L&apos;offre « {candidate?.jobPostingTitle ?? "—"} » peut être marquée
                pourvue et retirée de votre page, ou rester ouverte s&apos;il reste des postes à combler.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button onClick={() => void closeOffer()} disabled={busy}>
                {busy && <Spinner />}
                Oui, retirer l&apos;offre
              </Button>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                Non, la garder
              </Button>
            </DialogFooter>
          </>
        )}

        {step === "aviser" && (
          <>
            <DialogHeader>
              <DialogTitle>Écrire aux autres candidats ?</DialogTitle>
              <DialogDescription>
                {others.length === 1
                  ? "Une autre personne a postulé sur cette offre et attend une réponse."
                  : `${others.length} autres personnes ont postulé sur cette offre et attendent une réponse.`}{" "}
                Le message part à chacune séparément, et elles passent à « Refusé ».
              </DialogDescription>
            </DialogHeader>

            <FieldGroup>
              <p className="text-sm text-muted-foreground">
                {others.map((other) => `${other.firstName} ${other.lastName}`.trim()).join(", ")}
              </p>
              <Field>
                <FieldLabel htmlFor="others-subject">
                  Sujet
                  <RequiredMark />
                </FieldLabel>
                <Input id="others-subject" maxLength={300} value={subject} onChange={(event) => setSubject(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="others-message">
                  Message
                  <RequiredMark />
                </FieldLabel>
                <Textarea
                  id="others-message"
                  rows={10}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                />
                <FieldDescription>
                  {"« {prénom} », « {poste} » et « {entreprise} » sont remplacés pour chaque personne."}
                </FieldDescription>
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button onClick={() => void notifyOthers()} disabled={busy}>
                {busy && <Spinner />}
                <Mail />
                Envoyer le courriel
              </Button>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                Ne rien envoyer
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ResumeLink({ candidate }: { candidate: Candidate }) {
  const link = useMediaLink();

  if (!candidate.resumeMediaAssetId || !candidate.resumeFileName) return null;

  async function open() {
    try {
      const { url } = await link.mutateAsync(candidate.resumeMediaAssetId!);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("Impossible d'ouvrir ce CV.");
    }
  }

  return (
    <Button variant="link" size="sm" className="mt-1 h-auto p-0 text-sm" onClick={open} disabled={link.isPending}>
      <Paperclip className="size-3.5" />
      {candidate.resumeFileName}
    </Button>
  );
}

/** What the row and the detail both offer: hire, refuse, delete. */
function CandidateActions({
  candidate,
  onHire,
  onRefuse,
  onDelete,
  refusing,
  onInterview,
  compact = false,
}: {
  candidate: Candidate;
  onHire: () => void;
  onRefuse: () => void;
  onDelete: () => void;
  refusing: boolean;
  /** Offered in the detail: moves a new application to « Entrevue ». */
  onInterview?: () => void;
  /** Icons only under sm, for the list. */
  compact?: boolean;
}) {
  const label = (text: string) => <span className={compact ? "sr-only sm:not-sr-only" : undefined}>{text}</span>;
  const canDecide = !candidate.employeeId && candidate.status !== "Embauche";

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5" onClick={(event) => event.stopPropagation()}>
      {canDecide && onInterview && candidate.status === "Nouveau" && (
        <Button size="sm" variant="outline" onClick={onInterview} disabled={refusing} aria-label="Passer en entrevue">
          <CalendarClock />
          {label("Passer en entrevue")}
        </Button>
      )}
      {canDecide && (
        <Button size="sm" onClick={onHire} aria-label="Engager l'employé">
          <UserPlus />
          {label("Engager l'employé")}
        </Button>
      )}
      {canDecide && candidate.status !== "Refuse" && (
        <Button size="sm" variant="outline" onClick={onRefuse} disabled={refusing} aria-label="Refuser">
          {refusing ? <Spinner /> : <UserX />}
          {label("Refuser")}
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        className="text-destructive hover:text-destructive"
        onClick={onDelete}
        aria-label="Supprimer"
      >
        <Trash2 />
        {label("Supprimer")}
      </Button>
    </div>
  );
}

/** The CV that came with the application, shown in place when it is a PDF. */
function ResumePreview({ candidate }: { candidate: Candidate }) {
  const isPdf = /\.pdf$/i.test(candidate.resumeFileName ?? "");
  const { data: url, isLoading, isError } = useMediaUrl(isPdf ? candidate.resumeMediaAssetId : null);

  if (!candidate.resumeMediaAssetId) {
    return (
      <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">
        Aucun CV joint à cette candidature.
      </div>
    );
  }
  if (!isPdf) return <ResumeLink candidate={candidate} />;

  return (
    <PdfViewer
      url={url ?? null}
      loading={isLoading}
      error={isError ? "Le CV n'a pas pu être chargé." : null}
      fileName={candidate.resumeFileName ?? "CV.pdf"}
      title="CV"
      className="h-[70vh]"
    />
  );
}

/**
 * One application, read rather than edited: who, for what, how to reach them, the CV beside it,
 * and the three decisions taken from here. Editing is one button away, not the default.
 */
function CandidateDetailSheet({
  candidate,
  onOpenChange,
  onEdit,
  onHire,
  onRefuse,
  onInterview,
  onDelete,
  refusing,
}: {
  candidate?: Candidate;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onHire: () => void;
  onRefuse: () => void;
  onInterview: () => void;
  onDelete: () => void;
  refusing: boolean;
}) {
  return (
    <Sheet open={Boolean(candidate)} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-4xl">
        {candidate && (
          <>
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <SheetTitle>
                  {candidate.firstName} {candidate.lastName}
                </SheetTitle>
                <Badge variant={candidateStatusBadgeVariant[candidate.status]}>
                  {candidateStatusLabels[candidate.status]}
                </Badge>
              </div>
              <SheetDescription>
                {[
                  candidate.jobPostingTitle ?? candidate.desiredJobTitle,
                  candidate.source,
                  `Postulé le ${formatDateOnly(candidate.appliedOn)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  {candidate.phone && (
                    <a href={`tel:${candidate.phone}`} className="inline-flex items-center gap-1.5 text-foreground hover:underline">
                      <Phone className="size-3.5 shrink-0" />
                      {candidate.phone}
                    </a>
                  )}
                  {candidate.email && (
                    <a href={`mailto:${candidate.email}`} className="inline-flex items-center gap-1.5 text-foreground hover:underline">
                      <Mail className="size-3.5 shrink-0" />
                      {candidate.email}
                    </a>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <CandidateActions
                    candidate={candidate}
                    onHire={onHire}
                    onRefuse={onRefuse}
                    onInterview={onInterview}
                    onDelete={onDelete}
                    refusing={refusing}
                  />
                  <Button size="sm" variant="ghost" onClick={onEdit}>
                    <Pencil />
                    Modifier
                  </Button>
                </div>
              </div>

              {candidate.notes && (
                <p className="whitespace-pre-line rounded-lg bg-muted/50 p-3 text-sm text-foreground">{candidate.notes}</p>
              )}

              {candidate.employeeId && (
                <Link
                  href={`/ressources-humaines/employes/${candidate.employeeId}`}
                  className="block text-sm text-primary underline-offset-4 hover:underline"
                >
                  Voir sa fiche d&apos;employé
                </Link>
              )}

              <ResumePreview candidate={candidate} />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Still waiting on a decision: not hired, refused or withdrawn. What À traiter lists and counts. */
export function isPendingCandidate(candidate: Candidate) {
  return (
    !candidate.employeeId &&
    (candidate.status === "Nouveau" || candidate.status === "Entrevue" || candidate.status === "Offre")
  );
}

/** Who applied, newest first. A pile of CVs is worked from the top. */
export function CandidatesSection({
  jobPosting,
  onClearJobPosting,
  pendingOnly = false,
}: {
  /** Set when the section was opened from one posting's application count. */
  jobPosting?: { id: string; title: string };
  onClearJobPosting?: () => void;
  /** À traiter: only the candidates still waiting on a decision. */
  pendingOnly?: boolean;
} = {}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search, 300);
  const { data, isLoading, isError, error, refetch } = useCandidatesQuery(
    debounced,
    undefined,
    jobPosting?.id,
  );
  const remove = useDeleteCandidate();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Candidate | undefined>(undefined);
  const [hiring, setHiring] = useState<Candidate | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<Candidate | undefined>(undefined);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const save = useSaveCandidate();
  // Read from the list so the detail follows a refusal or a hire without being reopened.
  const viewing = viewingId ? data?.find((candidate) => candidate.id === viewingId) : undefined;

  async function setStatus(candidate: Candidate, status: CandidateStatus) {
    try {
      await save.mutateAsync({
        id: candidate.id,
        values: {
          firstName: candidate.firstName,
          lastName: candidate.lastName,
          email: candidate.email,
          phone: candidate.phone,
          desiredJobTitle: candidate.desiredJobTitle,
          source: candidate.source,
          status,
          appliedOn: candidate.appliedOn,
          resumeMediaAssetId: candidate.resumeMediaAssetId,
          notes: candidate.notes,
          jobPostingId: candidate.jobPostingId,
        },
      });
      toast.success(
        status === "Entrevue"
          ? `${candidate.firstName} ${candidate.lastName} passe en entrevue.`
          : `${candidate.firstName} ${candidate.lastName} est marqué refusé.`,
      );
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de changer l'étape de ce candidat.");
    }
  }

  // Arrived from the e-mail about an application (?candidat=…): that candidate's file opens as
  // soon as the list has it, once.
  const searchParams = useSearchParams();
  const [linked, setLinked] = useState(() => searchParams.get("candidat"));
  if (linked && data) {
    const found = data.find((candidate) => candidate.id === linked);
    setLinked(null);
    if (found) setViewingId(found.id);
  }

  const formKey = `${editing?.id ?? "nouveau"}-${formOpen}`;

  function openCreate() {
    setEditing(undefined);
    setFormOpen(true);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    try {
      await remove.mutateAsync(deleteTarget.id);
      toast.success("Candidat supprimé.");
      if (viewingId === deleteTarget.id) setViewingId(null);
      setDeleteTarget(undefined);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de retirer ce candidat.");
    }
  }

  const addButton = (
    <Button onClick={openCreate}>
      <Plus />
      Ajouter un candidat
    </Button>
  );

  const items = (data ?? []).filter((candidate) => !pendingOnly || isPendingCandidate(candidate));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Candidats</h2>
          <p className="text-sm text-muted-foreground">
            {jobPosting
              ? `Les candidatures reçues pour « ${jobPosting.title} ».`
              : pendingOnly
                ? "Les candidatures nouvelles, en entrevue ou avec une offre : celles qui attendent une décision."
                : "Qui a postulé, et où chacun est rendu."}
          </p>
        </div>
        {addButton}
      </div>

      {/* Said out loud, with the way out beside it. A filtered list that looks like the whole
          list is how somebody concludes they have three candidates when they have thirty. */}
      {jobPosting && onClearJobPosting && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
          <Briefcase className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            Filtré sur une offre d&apos;emploi
          </span>
          <Button variant="outline" size="sm" onClick={onClearJobPosting}>
            Voir tous les candidats
          </Button>
        </div>
      )}

      <div className="mb-3">
        <Field>
          <FieldLabel htmlFor="candidates-search">Rechercher</FieldLabel>
          <SearchInput
            id="candidates-search"
            value={search}
            onChange={setSearch}
            placeholder="Nom, poste visé ou provenance…"
          />
        </Field>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : isError ? (
        <LoadErrorState
          error={error}
          title="Candidats indisponibles"
          fallback="Les candidats n'ont pas pu être chargés."
          onRetry={() => refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={UserSearch}
          title={debounced ? "Aucun candidat trouvé" : pendingOnly ? "Aucun candidat à traiter" : "Aucun candidat"}
          description={
            debounced
              ? "Aucun nom, poste ou provenance ne correspond à cette recherche."
              : pendingOnly
                ? "Toutes les candidatures ont reçu une réponse."
                : "Ajoutez les gens qui postulent : vous les retrouverez quand un poste s'ouvrira."
          }
          action={debounced ? undefined : addButton}
        />
      ) : (
        <ul className="space-y-2">
          {items.map((candidate) => (
            <li
              key={candidate.id}
              {...rowOpenProps(() => setViewingId(candidate.id), "Ouvrir la candidature")}
              className={cn("flex items-start justify-between gap-3 rounded-lg border border-border bg-card p-3", rowOpenClassName)}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">
                    {candidate.firstName} {candidate.lastName}
                  </span>
                  <Badge variant={candidateStatusBadgeVariant[candidate.status]}>
                    {candidateStatusLabels[candidate.status]}
                  </Badge>
                </div>

                <p className="mt-0.5 text-sm text-muted-foreground">
                  {[
                    candidate.desiredJobTitle,
                    candidate.source,
                    `Postulé le ${formatDateOnly(candidate.appliedOn)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>

                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  {candidate.phone && (
                    <a href={`tel:${candidate.phone}`} className="inline-flex items-center gap-1.5 text-foreground hover:underline">
                      <Phone className="size-3.5 shrink-0" />
                      {candidate.phone}
                    </a>
                  )}
                  {candidate.email && (
                    <a href={`mailto:${candidate.email}`} className="inline-flex items-center gap-1.5 text-foreground hover:underline">
                      <Mail className="size-3.5 shrink-0" />
                      {candidate.email}
                    </a>
                  )}
                </div>

                {candidate.notes && (
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{candidate.notes}</p>
                )}

                <ResumeLink candidate={candidate} />

                {candidate.employeeId && (
                  <Link
                    href={`/ressources-humaines/employes/${candidate.employeeId}`}
                    className="mt-1 block text-sm text-primary underline-offset-4 hover:underline"
                  >
                    Voir sa fiche d&apos;employé
                  </Link>
                )}
              </div>

              <CandidateActions
                candidate={candidate}
                compact
                onHire={() => setHiring(candidate)}
                onRefuse={() => void setStatus(candidate, "Refuse")}
                onDelete={() => setDeleteTarget(candidate)}
                refusing={save.isPending && save.variables?.id === candidate.id}
              />
            </li>
          ))}
        </ul>
      )}

      <CandidateFormSheet
        key={formKey}
        open={formOpen}
        onOpenChange={setFormOpen}
        candidate={editing}
        defaultJobPostingId={jobPosting?.id}
      />

      <CandidateDetailSheet
        candidate={viewing}
        onOpenChange={(open) => !open && setViewingId(null)}
        onEdit={() => {
          setEditing(viewing);
          setFormOpen(true);
        }}
        onHire={() => setHiring(viewing)}
        onRefuse={() => viewing && void setStatus(viewing, "Refuse")}
        onInterview={() => viewing && void setStatus(viewing, "Entrevue")}
        onDelete={() => setDeleteTarget(viewing)}
        refusing={save.isPending && save.variables?.id === viewing?.id}
      />

      <HireDialog
        key={hiring?.id ?? "aucun"}
        candidate={hiring}
        onOpenChange={(open) => !open && setHiring(undefined)}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(undefined)}
        title="Supprimer ce candidat ?"
        description={`${deleteTarget?.firstName ?? ""} ${deleteTarget?.lastName ?? ""} sera supprimé de la liste. Son CV reste dans la bibliothèque.`}
        onConfirm={confirmDelete}
        pending={remove.isPending}
      />
    </div>
  );
}
