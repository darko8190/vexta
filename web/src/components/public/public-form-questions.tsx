"use client";

import { useState } from "react";
import { KeyRound, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { AnswerField } from "@/components/forms/fill-form-sheet";
import type { usePublicFormFill } from "@/components/public/use-public-form";
import { useAuth } from "@/lib/auth-context";
import { ex } from "@/lib/placeholders";
import { visibleFields } from "@/lib/request-subject";
import type { FormField } from "@/lib/types";

type Fill = ReturnType<typeof usePublicFormFill<unknown>>;

/**
 * The questions of a public form, as far as the answers so far call for them: a quote request
 * shows its asset and address questions only for what it is about. Shared by the dialog, the
 * column on a company's page and the form's own page.
 */
export function PublicFormQuestions({ fill }: { fill: Fill }) {
  const fields = fill.fields ?? [];
  const email = fields
    .filter((field) => field.target === "Courriel")
    .map((field) => fill.answers[field.id]?.trim() ?? "")
    .find(Boolean);

  return (
    <>
      {visibleFields(fields, fill.answers).map((field) =>
        field.type === "ActifClient" ? (
          <PublicAssetQuestion
            key={field.id}
            field={field}
            value={fill.answers[field.id] ?? ""}
            onChange={(value) => fill.setAnswer(field.id, value)}
            fill={fill}
            email={email ?? ""}
          />
        ) : (
          <AnswerField
            key={field.id}
            field={field}
            value={fill.answers[field.id] ?? ""}
            onChange={(value) => fill.setAnswer(field.id, value)}
            invalid={false}
          />
        ),
      )}
    </>
  );
}

/** What somebody types to describe an asset that is not in a list. Sent as JSON in the answer. */
interface Described {
  label: string;
  make: string;
  model: string;
  year: string;
  serialNumber: string;
}

const NONE = "__aucun__";
const DESCRIBE = "__nouveau__";
const BLANK: Described = { label: "", make: "", model: "", year: "", serialNumber: "" };

function readDescribed(value: string): Described | null {
  if (!value.trimStart().startsWith("{")) return null;
  try {
    const parsed = JSON.parse(value) as Partial<Record<keyof Described, string | number | null>>;
    return {
      label: String(parsed.label ?? ""),
      make: String(parsed.make ?? ""),
      model: String(parsed.model ?? ""),
      year: parsed.year == null ? "" : String(parsed.year),
      serialNumber: String(parsed.serialNumber ?? ""),
    };
  } catch {
    return { ...BLANK };
  }
}

function writeDescribed(described: Described): string {
  const year = Number.parseInt(described.year, 10);
  return JSON.stringify({
    label: described.label,
    make: described.make || null,
    model: described.model || null,
    year: Number.isFinite(year) ? year : null,
    serialNumber: described.serialNumber || null,
  });
}

/**
 * The asset a quote request is about: one of those the company keeps for this person, or a new
 * one described here and filed on their record when the request is sent.
 *
 * Signed in, the list is the account's. Without an account, the list opens to whoever reads the
 * mailbox typed in the « Courriel » question: a code goes there and is typed back here.
 */
function PublicAssetQuestion({
  field,
  value,
  onChange,
  fill,
  email,
}: {
  field: FormField;
  value: string;
  onChange: (value: string) => void;
  fill: Fill;
  email: string;
}) {
  const { user } = useAuth();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const id = `answer-${field.id}`;
  const assets = fill.assets ?? [];
  const described = readDescribed(value);
  const canFind = !user && !fill.assetsByCode && assets.length === 0;

  async function sendCode() {
    setBusy(true);
    setProblem(null);
    const failed = await fill.requestCode(email);
    setBusy(false);
    if (failed) setProblem(failed);
    else setNotice(`Si ${email} est dans le dossier de l'entreprise, un code vient d'y être envoyé.`);
  }

  async function checkCode() {
    setBusy(true);
    setProblem(null);
    const failed = await fill.verifyCode(code.trim());
    setBusy(false);
    if (failed) setProblem(failed);
    else {
      setNotice(null);
      setCode("");
    }
  }

  function describe(change: Partial<Described>) {
    onChange(writeDescribed({ ...(described ?? BLANK), ...change }));
  }

  return (
    <Field>
      <FieldLabel htmlFor={described ? `${id}-label` : id}>
        {field.label}
        {field.isRequired && <RequiredMark />}
      </FieldLabel>

      {described ? (
        <div className="space-y-3 rounded-lg border border-border p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm text-muted-foreground">Il s&apos;ajoute à votre dossier avec la demande.</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>
              <X />
              Annuler
            </Button>
          </div>
          <Field>
            <FieldLabel htmlFor={`${id}-label`}>
              Nom de l&apos;actif
              <RequiredMark />
            </FieldLabel>
            <Input
              id={`${id}-label`}
              value={described.label}
              onChange={(event) => describe({ label: event.target.value })}
              placeholder={ex("Camionnette, chalet, thermopompe")}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${id}-make`}>Marque</FieldLabel>
              <Input id={`${id}-make`} value={described.make} onChange={(event) => describe({ make: event.target.value })} />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-model`}>Modèle</FieldLabel>
              <Input id={`${id}-model`} value={described.model} onChange={(event) => describe({ model: event.target.value })} />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-year`}>Année</FieldLabel>
              <Input
                id={`${id}-year`}
                type="number"
                inputMode="numeric"
                value={described.year}
                onChange={(event) => describe({ year: event.target.value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-serial`}>Numéro de série</FieldLabel>
              <Input
                id={`${id}-serial`}
                value={described.serialNumber}
                onChange={(event) => describe({ serialNumber: event.target.value })}
              />
            </Field>
          </div>
        </div>
      ) : assets.length > 0 ? (
        <Select
          value={value || NONE}
          onValueChange={(next) =>
            onChange(next === DESCRIBE ? writeDescribed(BLANK) : !next || next === NONE ? "" : next)
          }
        >
          <SelectTrigger id={id} className="w-full">
            <SelectValue>
              {(current: string) =>
                current === NONE ? "Aucun" : (assets.find((asset) => asset.id === current)?.label ?? "Aucun")
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Aucun</SelectItem>
            {assets.map((asset) => (
              <SelectItem key={asset.id} value={asset.id}>
                {asset.label}
              </SelectItem>
            ))}
            <SelectItem value={DESCRIBE}>Un autre actif : le décrire</SelectItem>
          </SelectContent>
        </Select>
      ) : (
        <div className="space-y-3">
          {fill.assetsByCode && (
            <FieldDescription>Aucun actif à ce courriel pour l&apos;instant : décrivez-le.</FieldDescription>
          )}

          {canFind && (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-sm text-muted-foreground">
                L&apos;entreprise a peut-être déjà vos actifs à votre courriel. Recevez un code pour les retrouver.
              </p>
              {fill.codeSent ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id={`${id}-code`}
                    aria-label="Code reçu par courriel"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    className="w-32 font-mono"
                  />
                  <Button type="button" onClick={() => void checkCode()} disabled={busy || code.trim().length < 6}>
                    {busy && <Spinner />}
                    Vérifier le code
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => void sendCode()} disabled={busy}>
                    Renvoyer
                  </Button>
                </div>
              ) : (
                <Button type="button" variant="outline" onClick={() => void sendCode()} disabled={busy || !email}>
                  {busy ? <Spinner /> : <KeyRound />}
                  Recevoir un code par courriel
                </Button>
              )}
              {!email && <FieldDescription>Inscrivez d&apos;abord votre courriel plus haut.</FieldDescription>}
              {notice && <FieldDescription>{notice}</FieldDescription>}
              {problem && <p className="text-sm text-destructive">{problem}</p>}
            </div>
          )}

          <Button type="button" variant="outline" onClick={() => onChange(writeDescribed(BLANK))}>
            <Plus />
            Décrire un actif
          </Button>
        </div>
      )}

      {field.helpText && <FieldDescription>{field.helpText}</FieldDescription>}
    </Field>
  );
}
