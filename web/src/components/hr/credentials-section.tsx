"use client";

import { useRef, useState } from "react";
import { GraduationCap, MoreHorizontal, Paperclip, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { EmployeePicker } from "@/components/team/employee-picker";
import { EmployeeMultiSelect } from "@/components/team/employee-multi-select";
import {
  useCredentialTypesQuery,
  useCredentialsQuery,
  useDeleteCredential,
  useSaveCredential,
} from "@/hooks/use-employee-file";
import { useMediaLink, useUploadMedia } from "@/hooks/use-media";
import { ApiError } from "@/lib/api";
import { credentialExpiryLabel, credentialKindLabels } from "@/lib/labels";
import { formatDateOnly } from "@/lib/dates";
import { ex } from "@/lib/placeholders";
import type { CredentialKind, EmployeeCredential } from "@/lib/types";
import { rowOpenClassName, rowOpenProps } from "@/components/layout/row-open";
import { cn } from "@/lib/utils";

const kinds = Object.keys(credentialKindLabels) as CredentialKind[];

/** The type select's value for a type the company named: « type:<name> ». */
const OWN_TYPE = "type:";

/** Within this many days, a card is « bientôt expirée »: time enough to book the course. */
const SOON_DAYS = 60;

/** The list in the groups it is read by: what already stopped counting first, what never does last. */
const CREDENTIAL_GROUPS: {
  key: string;
  label: string;
  variant: "destructive" | "secondary" | "outline";
  test: (credential: EmployeeCredential) => boolean;
}[] = [
  { key: "expire", label: "Expirées", variant: "destructive", test: (c) => c.daysUntilExpiry !== null && c.daysUntilExpiry < 0 },
  {
    key: "bientot",
    label: `Expirent d'ici ${SOON_DAYS} jours`,
    variant: "secondary",
    test: (c) => c.daysUntilExpiry !== null && c.daysUntilExpiry >= 0 && c.daysUntilExpiry <= SOON_DAYS,
  },
  { key: "valide", label: "Valides", variant: "outline", test: (c) => c.daysUntilExpiry !== null && c.daysUntilExpiry > SOON_DAYS },
  { key: "permanent", label: "Sans expiration", variant: "outline", test: (c) => c.daysUntilExpiry === null },
];

function CredentialFormSheet({
  open,
  onOpenChange,
  credential,
  employeeId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  credential?: EmployeeCredential;
  employeeId?: string;
}) {
  const isEditing = Boolean(credential);
  const save = useSaveCredential();
  const upload = useUploadMedia();

  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  const [owner, setOwner] = useState(credential?.employeeId ?? employeeId ?? "");
  // A new one can go to several people at once: the whole crew took the same course.
  const [owners, setOwners] = useState<string[]>(employeeId ? [employeeId] : []);
  const [kindChoice, setKindChoice] = useState<string>(
    credential?.kindLabel ? `${OWN_TYPE}${credential.kindLabel}` : (credential?.kind ?? "Formation"),
  );
  const [addingType, setAddingType] = useState(false);
  const [newType, setNewType] = useState("");
  const { data: ownTypes } = useCredentialTypesQuery(open);
  const kindLabel = kindChoice.startsWith(OWN_TYPE) ? kindChoice.slice(OWN_TYPE.length) : null;
  const kind: CredentialKind = kindLabel ? (credential?.kind ?? "Formation") : (kindChoice as CredentialKind);
  const typeNames = Array.from(new Set([...(ownTypes ?? []), ...(kindLabel ? [kindLabel] : [])]));
  const multiple = !credential && !employeeId;

  function addType() {
    const typed = newType.trim();
    if (!typed) return;
    if (typed.length > 60) {
      toast.error("Le type ne peut pas dépasser 60 caractères.");
      return;
    }
    setKindChoice(`${OWN_TYPE}${typed}`);
    setNewType("");
    setAddingType(false);
  }
  const [name, setName] = useState(credential?.name ?? "");
  const [issuer, setIssuer] = useState(credential?.issuer ?? "");
  const [reference, setReference] = useState(credential?.reference ?? "");
  const [issuedOn, setIssuedOn] = useState(credential?.issuedOn ?? "");
  const [expiresOn, setExpiresOn] = useState(credential?.expiresOn ?? "");
  const [note, setNote] = useState(credential?.note ?? "");

  async function onSubmit() {
    const people = multiple ? owners : [owner];
    if (people.length === 0 || !people[0]) {
      toast.error("Choisissez de qui il s'agit.");
      return;
    }
    if (!name.trim()) {
      toast.error("Donnez un nom à cette formation ou à ce permis.");
      return;
    }

    try {
      // The card is uploaded first and only a stored file gets written onto the row: the other
      // order leaves a credential pointing at nothing.
      const assetId = file ? (await upload.mutateAsync(file)).id : credential?.mediaAssetId ?? null;

      for (const person of people) {
      await save.mutateAsync({
        id: credential?.id ?? null,
        values: {
          employeeId: person,
          kind,
          kindLabel,
          name: name.trim(),
          issuer: issuer.trim() || null,
          reference: reference.trim() || null,
          issuedOn: issuedOn || null,
          expiresOn: expiresOn || null,
          mediaAssetId: assetId,
          note: note.trim() || null,
        },
      });
      }

      toast.success(isEditing ? "Mise à jour." : people.length > 1 ? `Ajoutée au dossier de ${people.length} employés.` : "Ajoutée au dossier.");
      onOpenChange(false);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Impossible d'enregistrer.",
      );
    }
  }

  const busy = save.isPending || upload.isPending;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{isEditing ? "Modifier" : "Nouvelle formation ou permis"}</SheetTitle>
          <SheetDescription>
            La date d&apos;expiration est ce qui compte : c&apos;est elle qui fait refuser
            quelqu&apos;un à la barrière.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4">
          <FieldGroup>
            {multiple && (
              <Field>
                <FieldLabel htmlFor="credential-employees">
                  Employés
                  <RequiredMark />
                </FieldLabel>
                <EmployeeMultiSelect
                  id="credential-employees"
                  value={owners}
                  onChange={setOwners}
                  emptyLabel="Choisir les employés"
                />
                <FieldDescription>Une même formation pour plusieurs personnes : une fiche chacune.</FieldDescription>
              </Field>
            )}
            {isEditing && !employeeId && (
              <Field>
                <FieldLabel htmlFor="credential-employee">
                  Employé
                  <RequiredMark />
                </FieldLabel>
                <EmployeePicker id="credential-employee" value={owner} onChange={setOwner} />
              </Field>
            )}

            <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
              <Field>
                <FieldLabel htmlFor="credential-kind">Type</FieldLabel>
                <div className="flex gap-2">
                  <Select value={kindChoice} onValueChange={(value) => setKindChoice(value ?? "Formation")}>
                    <SelectTrigger id="credential-kind" className="w-full min-w-0">
                      <SelectValue>
                        {(value: string) =>
                          value.startsWith(OWN_TYPE)
                            ? value.slice(OWN_TYPE.length)
                            : credentialKindLabels[value as CredentialKind]
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {kinds.map((value) => (
                        <SelectItem key={value} value={value}>
                          {credentialKindLabels[value]}
                        </SelectItem>
                      ))}
                      {typeNames.map((typeName) => (
                        <SelectItem key={typeName} value={`${OWN_TYPE}${typeName}`}>
                          {typeName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Ajouter un type"
                    title="Ajouter un type"
                    onClick={() => setAddingType((current) => !current)}
                  >
                    <Plus />
                  </Button>
                </div>
                {addingType && (
                  <div className="flex gap-2">
                    <Input
                      aria-label="Nouveau type"
                      value={newType}
                      onChange={(event) => setNewType(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addType();
                        }
                      }}
                      placeholder={ex("Attestation")}
                      autoFocus
                    />
                    <Button type="button" onClick={addType} disabled={!newType.trim()}>
                      Ajouter
                    </Button>
                  </div>
                )}
              </Field>

              <Field>
                <FieldLabel htmlFor="credential-name">
                  Nom
                  <RequiredMark />
                </FieldLabel>
                <Input
                  id="credential-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={ex("ASP Construction — Santé et sécurité")}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="credential-issuer">Émis par</FieldLabel>
                <Input
                  id="credential-issuer"
                  value={issuer}
                  onChange={(event) => setIssuer(event.target.value)}
                  placeholder={ex("ASP Construction")}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="credential-reference">Numéro</FieldLabel>
                <Input
                  id="credential-reference"
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder={ex("A-123456")}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="credential-issued">Émise le</FieldLabel>
                <Input
                  id="credential-issued"
                  type="date"
                  value={issuedOn}
                  onChange={(event) => setIssuedOn(event.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="credential-expires">Expire le</FieldLabel>
                <Input
                  id="credential-expires"
                  type="date"
                  value={expiresOn}
                  onChange={(event) => setExpiresOn(event.target.value)}
                />
                <FieldDescription>Laissez vide si elle n&apos;expire pas.</FieldDescription>
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="credential-file">Carte</FieldLabel>
              <input
                ref={fileInput}
                id="credential-file"
                type="file"
                className="sr-only"
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  event.target.value = "";
                }}
              />
              <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
                <Upload />
                {file || credential?.fileName ? "Changer le fichier" : "Joindre une photo"}
              </Button>
              <FieldDescription>
                {file
                  ? file.name
                  : credential?.fileName
                    ? `${credential.fileName} est au dossier.`
                    : "Facultatif. Les dates ci-dessus sont ce qui compte, pas l'image."}
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="credential-note">Note</FieldLabel>
              <Textarea
                id="credential-note"
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder={ex("À renouveler avant le début du chantier de l'été.")}
              />
            </Field>
          </FieldGroup>
        </div>

        <SheetFooter>
          <Button type="button" onClick={onSubmit} disabled={busy}>
            {busy && <Spinner />}
            {isEditing ? "Enregistrer" : "Ajouter au dossier"}
          </Button>
          <SheetClose render={<Button type="button" variant="outline" />}>Annuler</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function AttachedFile({ credential }: { credential: EmployeeCredential }) {
  const link = useMediaLink();

  if (!credential.mediaAssetId || !credential.fileName) return null;

  // The link is signed on demand and expires, like every other file here: a URL kept on the row
  // would have stopped working by the time anybody clicked it.
  async function open(id: string) {
    try {
      const { url } = await link.mutateAsync(id);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("Impossible d'ouvrir ce fichier.");
    }
  }

  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3">
      <Button
        variant="link"
        size="sm"
        className="h-auto p-0 text-sm"
        onClick={(event) => {
          event.stopPropagation();
          void open(credential.mediaAssetId!);
        }}
        disabled={link.isPending}
      >
        <Paperclip className="size-3.5" />
        {credential.fileName}
      </Button>
      {(credential.moreMediaAssetIds ?? []).map((id, index) => (
        <Button
          key={id}
          variant="link"
          size="sm"
          className="h-auto p-0 text-sm"
          onClick={(event) => {
            event.stopPropagation();
            void open(id);
          }}
          disabled={link.isPending}
        >
          <Paperclip className="size-3.5" />
          Photo {index + 2}
        </Button>
      ))}
    </div>
  );
}

/**
 * Cards, courses and licences, soonest to expire first.
 *
 * The ordering is the feature. A list sorted by name tells you what somebody holds; this one
 * tells you who is about to be turned around at a gate, which is the only question anybody
 * opens it to answer.
 */
export function CredentialsSection({ employeeId }: { employeeId?: string }) {
  const { data, isLoading, isError, error, refetch } = useCredentialsQuery(employeeId);
  const remove = useDeleteCredential();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeCredential | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeCredential | undefined>(undefined);

  const formKey = `${editing?.id ?? "nouvelle"}-${formOpen}`;

  function openCreate() {
    setEditing(undefined);
    setFormOpen(true);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    try {
      await remove.mutateAsync(deleteTarget.id);
      toast.success("Retirée du dossier.");
      setDeleteTarget(undefined);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de retirer cette entrée.");
    }
  }

  const addButton = (
    <Button onClick={openCreate}>
      <Plus />
      Ajouter
    </Button>
  );

  const items = data ?? [];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Formations et permis</h2>
          <p className="text-sm text-muted-foreground">
            Les cartes de compétence et les formations, celles qui expirent le plus tôt en premier.
          </p>
        </div>
        {addButton}
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : isError ? (
        <LoadErrorState
          error={error}
          title="Formations indisponibles"
          fallback="Les formations et permis n'ont pas pu être chargés."
          onRetry={() => refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="Aucune formation au dossier"
          description="Ajoutez une carte de compétence ou une formation, avec la date où elle cesse de compter."
          action={addButton}
        />
      ) : (
        <div className="space-y-6">
          {CREDENTIAL_GROUPS.map((group) => ({ ...group, items: items.filter(group.test) }))
            .filter((group) => group.items.length > 0)
            .map((group) => (
              <section key={group.key} aria-label={group.label}>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
                  {group.label}
                  <Badge variant={group.variant} className="tabular-nums">{group.items.length}</Badge>
                </h3>
                <ul className="space-y-2">
                {group.items.map((credential) => {
                  const expiry = credentialExpiryLabel(credential.daysUntilExpiry);

                  return (
                    <li
                      key={credential.id}
                      {...rowOpenProps(() => { setEditing(credential); setFormOpen(true); }, "Ouvrir la fiche")}
                      className={cn("flex items-start justify-between gap-3 rounded-lg border border-border bg-card p-3", rowOpenClassName)}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-foreground">{credential.name}</span>
                          <Badge variant="secondary">{(credential.kindLabel ?? credentialKindLabels[credential.kind])}</Badge>
                          <Badge variant={expiry.variant}>{expiry.text}</Badge>
                          {credential.fromCv && <Badge variant="outline">Du CV de l&apos;employé</Badge>}
                        </div>

                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {[
                            employeeId ? null : credential.employeeName,
                            credential.issuer,
                            credential.reference,
                            credential.expiresOn ? `jusqu'au ${formatDateOnly(credential.expiresOn)}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>

                        {credential.note && (
                          <p className="mt-1 text-sm text-muted-foreground">{credential.note}</p>
                        )}

                        <AttachedFile credential={credential} />
                      </div>

                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button variant="ghost" size="icon" className="shrink-0" aria-label="Actions sur cette entrée">
                              <MoreHorizontal />
                            </Button>
                          }
                        />
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => {
                              setEditing(credential);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil />
                            Modifier
                          </DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(credential)}>
                            <Trash2 />
                            Retirer
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </li>
                  );
                })}
                </ul>
              </section>
            ))}
        </div>
      )}

      <CredentialFormSheet
        key={formKey}
        open={formOpen}
        onOpenChange={setFormOpen}
        credential={editing}
        employeeId={employeeId}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(undefined)}
        title="Retirer cette entrée ?"
        description={`${deleteTarget?.name ?? ""} sera retirée du dossier. Le fichier joint reste dans la bibliothèque.`}
        onConfirm={confirmDelete}
        pending={remove.isPending}
      />
    </div>
  );
}
