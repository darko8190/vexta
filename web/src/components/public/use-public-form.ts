"use client";

import { useCallback, useState } from "react";
import { visibleFields } from "@/lib/request-subject";
import type { FormField, PublicForm } from "@/lib/types";

/** One of the filler's assets, with its address when it has one. */
export interface PublicFormAsset {
  id: string;
  label: string;
  line1: string | null;
  line2: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  country: string | null;
}

/**
 * Loading a public form, holding the answers, and sending them back — the part shared by the
 * dialog on a company's page and the form's own page (/f/{id}). Only the way in differs: the
 * endpoint, and where the form sits in what it answers.
 */
export function usePublicFormFill<T>(
  endpoint: string,
  toForm: (payload: T) => PublicForm,
  /** Sent along with the answers: the e-mailed link's token, on the form's own page. */
  invitation: string | null = null,
) {
  const [payload, setPayload] = useState<T | null>(null);
  const [fields, setFields] = useState<FormField[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  // Null until read, or for somebody with no file here: the question then says so.
  const [assets, setAssets] = useState<PublicFormAsset[] | null>(null);
  // Without an account: the code sent to the address typed in, then the proof it was typed back.
  const [challenge, setChallenge] = useState<string | null>(null);
  const [assetProof, setAssetProof] = useState<string | null>(null);
  const formId = payload ? toForm(payload).id : null;

  const createsAccount = payload ? Boolean(toForm(payload).createsAccount) : false;
  // A form that opens a client file asks for an account just the same: the file is theirs.
  const requiresIdentification = payload ? Boolean(toForm(payload).requiresIdentification) || createsAccount : false;

  /** Starts over with empty answers; the questions are fetched only the first time. */
  async function load() {
    setError(null);
    setDone(null);
    setAnswers({});

    // Already in hand from a previous opening: somebody who closed the dialog to check their
    // kilometre reading should not wait for the questions a second time.
    if (fields) return;

    setLoading(true);

    try {
      const response = await fetch(endpoint, { cache: "no-store" });

      if (!response.ok) {
        setGone(true);
        setError("Ce formulaire n'est plus disponible.");
        return;
      }

      const loaded = (await response.json()) as T;
      setPayload(loaded);
      if (toForm(loaded).fields.some((field) => field.type === "ActifClient")) void loadAssets(toForm(loaded).id);

      // The public shape carries the options as one string per line, which is how they are
      // stored; AnswerField wants them split, like the staff shape it was written for.
      setFields(
        toForm(loaded).fields.map((field) => ({
          id: field.id,
          label: field.label,
          helpText: field.helpText,
          type: field.type,
          isRequired: field.isRequired,
          options: (field.options ?? "")
            .split("\n")
            .map((option) => option.trim())
            .filter(Boolean),
          // Kept so the visitor's own details can be put in (« utiliser mes informations »).
          target: (field.target ?? "Aucun") as FormField["target"],
          sortOrder: 0,
        })),
      );
    } catch {
      setError("Le formulaire n'a pas pu être chargé. Réessayez dans un instant.");
    } finally {
      setLoading(false);
    }
  }

  async function send() {
    setError(null);
    setSending(true);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invitation,
          assetProof,
          // Only what is on the screen: a question the request is not about goes back empty.
          answers: visibleFields(fields ?? [], answers).map((field) => ({
            fieldId: field.id,
            value: answers[field.id]?.trim() || null,
          })),
        }),
      });

      const result = (await response.json().catch(() => null)) as { message?: string } | null;

      if (!response.ok) {
        // The API says which question is missing, and which ceiling was reached. Worth showing
        // as it is: "une erreur est survenue" sends somebody away, "le téléphone est
        // obligatoire" gets the form filled.
        setError(result?.message ?? "Votre demande n'a pas pu être envoyée.");
        return;
      }

      setDone(result?.message ?? "Merci, votre demande est envoyée.");
    } catch {
      setError("Votre demande n'a pas pu être envoyée. Réessayez dans un instant.");
    } finally {
      setSending(false);
    }
  }

  /** The assets on the filler's file here, through the account or the e-mailed link. */
  async function loadAssets(formId: string) {
    try {
      const query = invitation ? `?jeton=${encodeURIComponent(invitation)}` : "";
      const response = await fetch(`/api/public/formulaire/${encodeURIComponent(formId)}/actifs${query}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const list = (await response.json()) as PublicFormAsset[];
      setAssets(list.length > 0 ? list : []);
    } catch {
      // The question says it has nothing to offer; the rest of the form still works.
    }
  }

  /**
   * Sends a code to the address typed in, so somebody without an account can open the assets
   * the company keeps for them. The answer is the same whether the address is known or not.
   */
  async function requestCode(email: string): Promise<string | null> {
    if (!formId) return "Le formulaire n'est pas encore chargé.";
    try {
      const response = await fetch(`/api/public/formulaire/${encodeURIComponent(formId)}/actifs/code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = (await response.json().catch(() => null)) as { challenge?: string; message?: string } | null;
      if (!response.ok || !result?.challenge) return result?.message ?? "Le code n'a pas pu être envoyé.";
      setChallenge(result.challenge);
      return null;
    } catch {
      return "Le code n'a pas pu être envoyé. Réessayez dans un instant.";
    }
  }

  /**
   * Whether the address typed has assets on file at the company, so a code is offered only when
   * there is something to find. False when it cannot be told.
   */
  const lookupAssets = useCallback(
    async (email: string): Promise<boolean> => {
      if (!formId) return false;
      try {
        const response = await fetch(`/api/public/formulaire/${encodeURIComponent(formId)}/actifs/connus`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        if (!response.ok) return false;
        const result = (await response.json().catch(() => null)) as { known?: boolean } | null;
        return result?.known === true;
      } catch {
        return false;
      }
    },
    [formId],
  );

  /** The code typed back: the assets on that address's file open. */
  async function verifyCode(code: string): Promise<string | null> {
    if (!formId || !challenge) return "Demandez d'abord un code.";
    try {
      const response = await fetch(`/api/public/formulaire/${encodeURIComponent(formId)}/actifs/verifier`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge, code }),
      });
      const result = (await response.json().catch(() => null)) as
        | { proof?: string; assets?: PublicFormAsset[]; message?: string }
        | null;
      if (!response.ok || !result?.proof) return result?.message ?? "Ce code n'a pas pu être vérifié.";
      setAssetProof(result.proof);
      setAssets(result.assets ?? []);
      setChallenge(null);
      return null;
    } catch {
      return "Ce code n'a pas pu être vérifié. Réessayez dans un instant.";
    }
  }

  /** Picking an asset with an address puts that address in the address questions: the work is there. */
  function setAnswer(fieldId: string, value: string) {
    const field = fields?.find((candidate) => candidate.id === fieldId);
    const asset = field?.type === "ActifClient" ? assets?.find((candidate) => candidate.id === value) : undefined;
    setAnswers((current) => {
      const next = { ...current, [fieldId]: value };
      if (asset?.line1) {
        const parts: Record<string, string | null> = {
          AdresseRue: asset.line1,
          AdresseComplement: asset.line2,
          AdresseVille: asset.city,
          AdresseProvince: asset.province,
          AdresseCodePostal: asset.postalCode,
          AdressePays: asset.country,
        };
        for (const candidate of fields ?? []) {
          const target = candidate.target ?? "Aucun";
          if (target in parts) next[candidate.id] = parts[target] ?? "";
        }
      }
      return next;
    });
  }

  return {
    payload,
    fields,
    answers,
    setAnswer,
    assets: assets ?? undefined,
    /** Whether the asset list was opened by a code, rather than by an account or a link. */
    assetsByCode: assetProof !== null,
    codeSent: challenge !== null,
    lookupAssets,
    requestCode,
    verifyCode,
    loading,
    sending,
    error,
    gone,
    done,
    requiresIdentification,
    createsAccount,
    load,
    send,
  };
}
