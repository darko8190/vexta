"use client";

import { Controller, useFieldArray, type Control } from "react-hook-form";
import { Languages, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { RequiredMark } from "@/components/ui/required-mark";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { languageLevelLabels } from "@/lib/labels";
import { ex } from "@/lib/placeholders";
import type { LanguageLevel, PersonalLanguage } from "@/lib/types";

export const MAX_LANGUAGES = 20;

const LEVELS = Object.keys(languageLevelLabels) as LanguageLevel[];

/** Offered as the name is typed; any other language can be written in. */
const COMMON = ["Français", "Anglais", "Espagnol", "Portugais", "Italien", "Allemand", "Arabe", "Mandarin", "Créole haïtien", "Vietnamien"];

interface LanguagesFormShape {
  languages: PersonalLanguage[];
}

function LevelSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: LanguageLevel;
  onChange: (value: LanguageLevel) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange((next ?? "Aucun") as LanguageLevel)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue>{(level: LanguageLevel) => languageLevelLabels[level]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {LEVELS.map((level) => (
          <SelectItem key={level} value={level}>
            {languageLevelLabels[level]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The languages on a CV, each spoken and written at its own level: « peut parler au client » and
 * « peut écrire le rapport » are different questions, and plenty of people answer only one.
 */
export function CvLanguages<T extends LanguagesFormShape>({ control }: { control: Control<T> }) {
  const typed = control as unknown as Control<LanguagesFormShape>;
  const languages = useFieldArray({ control: typed, name: "languages" });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Langues</CardTitle>
        <CardDescription>
          Ajoutez chaque langue et dites à quel niveau vous la parlez et l&apos;écrivez.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {languages.fields.length === 0 && (
          <p className="text-sm text-muted-foreground">Aucune langue inscrite.</p>
        )}

        <datalist id="cv-language-names">
          {COMMON.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>

        {languages.fields.map((row, index) => (
          <div
            key={row.id}
            className="grid items-start gap-3 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_10rem_10rem_auto]"
          >
            <Controller
              name={`languages.${index}.name`}
              control={typed}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={`cv-lang-name-${index}`}>
                    Langue
                    <RequiredMark />
                  </FieldLabel>
                  <Input
                    {...field}
                    id={`cv-lang-name-${index}`}
                    list="cv-language-names"
                    placeholder={ex("Anglais")}
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            <Controller
              name={`languages.${index}.spoken`}
              control={typed}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor={`cv-lang-spoken-${index}`}>Parlée</FieldLabel>
                  <LevelSelect id={`cv-lang-spoken-${index}`} value={field.value} onChange={field.onChange} />
                </Field>
              )}
            />
            <Controller
              name={`languages.${index}.written`}
              control={typed}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor={`cv-lang-written-${index}`}>Écrite</FieldLabel>
                  <LevelSelect id={`cv-lang-written-${index}`} value={field.value} onChange={field.onChange} />
                </Field>
              )}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="sm:mt-6"
              onClick={() => languages.remove(index)}
              aria-label={`Retirer la langue ${index + 1}`}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}

        <Button
          type="button"
          variant="outline"
          disabled={languages.fields.length >= MAX_LANGUAGES}
          onClick={() =>
            languages.append({
              name: languages.fields.length === 0 ? "Français" : "",
              spoken: "Courant",
              written: "Courant",
            })
          }
        >
          <Languages className="size-4" />
          Ajouter une langue
        </Button>
      </CardContent>
    </Card>
  );
}
