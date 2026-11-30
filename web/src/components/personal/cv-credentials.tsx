"use client";

import { useRef } from "react";
import { Controller, useFieldArray, type Control, useWatch } from "react-hook-form";
import { BadgeCheck, ImagePlus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useMediaUrl, useUploadMedia } from "@/hooks/use-media";
import { credentialKindLabels } from "@/lib/labels";
import { ex } from "@/lib/placeholders";
import type { CredentialKind } from "@/lib/types";

export const MAX_CREDENTIALS = 30;
export const MAX_PHOTOS = 6;

const kinds = Object.keys(credentialKindLabels) as CredentialKind[];

export interface CredentialFormRow {
  /** The saved card's id, empty for a new one. Not "id": the field array keeps that for itself. */
  credentialId: string;
  kind: CredentialKind;
  name: string;
  startedOn: string;
  endedOn: string;
  note: string;
  photos: { id: string; fileName: string }[];
}

// The form this sits in: only the part it reads and writes.
interface CredentialsFormShape {
  credentials: CredentialFormRow[];
}

function PhotoThumb({ id, fileName, onRemove }: { id: string; fileName: string; onRemove: () => void }) {
  const { data: url } = useMediaUrl(id);

  return (
    <div className="group relative size-20 overflow-hidden rounded-md border border-border bg-muted">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" title={fileName}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link */}
          <img src={url} alt={fileName} className="size-full object-cover" />
        </a>
      ) : (
        <div className="flex size-full items-center justify-center">
          <Spinner />
        </div>
      )}
      <Button
        type="button"
        variant="secondary"
        size="icon"
        className="absolute top-1 right-1 size-6"
        onClick={onRemove}
        aria-label={`Retirer la photo ${fileName}`}
      >
        <X className="size-3.5" />
      </Button>
    </div>
  );
}

function PhotosField<T extends CredentialsFormShape>({
  control,
  index,
}: {
  control: Control<T>;
  index: number;
}) {
  const upload = useUploadMedia();
  const input = useRef<HTMLInputElement>(null);
  const typed = control as unknown as Control<CredentialsFormShape>;

  return (
    <Controller
      name={`credentials.${index}.photos`}
      control={typed}
      render={({ field }) => {
        const photos = field.value ?? [];

        async function add(files: FileList | null) {
          const list = Array.from(files ?? []).slice(0, MAX_PHOTOS - photos.length);
          const added: { id: string; fileName: string }[] = [];
          for (const file of list) {
            try {
              const asset = await upload.mutateAsync(file);
              added.push({ id: asset.id, fileName: asset.fileName });
            } catch (err) {
              toast.error(err instanceof Error ? err.message : `Impossible de téléverser ${file.name}.`);
            }
          }
          if (added.length > 0) field.onChange([...photos, ...added]);
        }

        return (
          <Field>
            <FieldLabel htmlFor={`cv-cred-photos-${index}`}>Photos</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {photos.map((photo) => (
                <PhotoThumb
                  key={photo.id}
                  id={photo.id}
                  fileName={photo.fileName}
                  onRemove={() => field.onChange(photos.filter((item) => item.id !== photo.id))}
                />
              ))}
              {photos.length < MAX_PHOTOS && (
                <Button
                  type="button"
                  variant="outline"
                  className="size-20 flex-col gap-1 text-xs"
                  disabled={upload.isPending}
                  onClick={() => input.current?.click()}
                >
                  {upload.isPending ? <Spinner /> : <ImagePlus className="size-5" />}
                  Ajouter
                </Button>
              )}
            </div>
            <input
              ref={input}
              id={`cv-cred-photos-${index}`}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="sr-only"
              onChange={(event) => {
                void add(event.target.files);
                event.target.value = "";
              }}
            />
          </Field>
        );
      }}
    />
  );
}

/**
 * The cards, licences and trainings on somebody's CV, one entry each with its dates and photos.
 *
 * Said plainly under the title that they go to the employers' files: a person who renews a card
 * here should know their foreman sees the new date without being told.
 */
export function CvCredentials<T extends CredentialsFormShape>({ control }: { control: Control<T> }) {
  const typed = control as unknown as Control<CredentialsFormShape>;
  const credentials = useFieldArray({ control: typed, name: "credentials" });
  const rows = useWatch({ control: typed, name: "credentials" });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cartes et compétences</CardTitle>
        <CardDescription>
          Cartes, permis et formations, avec leurs dates et une photo. Ils remplissent aussi votre
          dossier d&apos;employé dans chaque entreprise où vous travaillez.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {credentials.fields.length === 0 && (
          <p className="text-sm text-muted-foreground">Aucune carte inscrite.</p>
        )}

        {credentials.fields.map((row, index) => (
          <div key={row.id} className="rounded-lg border border-border p-3">
            <FieldGroup>
              <div className="flex items-start gap-3">
                <div className="grid flex-1 gap-4 sm:grid-cols-[12rem_1fr]">
                  <Controller
                    name={`credentials.${index}.kind`}
                    control={typed}
                    render={({ field }) => (
                      <Field>
                        <FieldLabel htmlFor={`cv-cred-kind-${index}`}>Type</FieldLabel>
                        <Select
                          value={field.value}
                          onValueChange={(value) => field.onChange((value ?? "Carte") as CredentialKind)}
                        >
                          <SelectTrigger id={`cv-cred-kind-${index}`} className="w-full">
                            <SelectValue>{(value: CredentialKind) => credentialKindLabels[value]}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {kinds.map((value) => (
                              <SelectItem key={value} value={value}>
                                {credentialKindLabels[value]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    )}
                  />
                  <Controller
                    name={`credentials.${index}.name`}
                    control={typed}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor={`cv-cred-name-${index}`}>
                          Nom
                          <RequiredMark />
                        </FieldLabel>
                        <Input
                          {...field}
                          id={`cv-cred-name-${index}`}
                          placeholder={ex(rows?.[index]?.kind === "Permis" ? "Classe 3" : "ASP Construction")}
                          aria-invalid={fieldState.invalid}
                        />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-6"
                  onClick={() => credentials.remove(index)}
                  aria-label={`Retirer la carte ${index + 1}`}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Controller
                  name={`credentials.${index}.startedOn`}
                  control={typed}
                  render={({ field }) => (
                    <Field>
                      <FieldLabel htmlFor={`cv-cred-start-${index}`}>Date de début</FieldLabel>
                      <Input {...field} id={`cv-cred-start-${index}`} type="date" />
                    </Field>
                  )}
                />
                <Controller
                  name={`credentials.${index}.endedOn`}
                  control={typed}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={`cv-cred-end-${index}`}>Date de fin</FieldLabel>
                      <Input {...field} id={`cv-cred-end-${index}`} type="date" aria-invalid={fieldState.invalid} />
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
              </div>

              <Controller
                name={`credentials.${index}.note`}
                control={typed}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor={`cv-cred-note-${index}`}>Note</FieldLabel>
                    <Textarea {...field} id={`cv-cred-note-${index}`} rows={2} aria-invalid={fieldState.invalid} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />

              <PhotosField control={typed} index={index} />
            </FieldGroup>
          </div>
        ))}

        <Button
          type="button"
          variant="outline"
          disabled={credentials.fields.length >= MAX_CREDENTIALS}
          onClick={() =>
            credentials.append({
              credentialId: "",
              kind: "Carte",
              name: "",
              startedOn: "",
              endedOn: "",
              note: "",
              photos: [],
            })
          }
        >
          <BadgeCheck className="size-4" />
          Ajouter une carte
        </Button>
      </CardContent>
    </Card>
  );
}
