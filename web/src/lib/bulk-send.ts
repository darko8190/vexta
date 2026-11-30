import { api, ApiError } from "@/lib/api";
import type { InvoiceSendDefaults } from "@/lib/types";

/**
 * Sends one invoice or quote by e-mail exactly as its send form would with nothing changed: to
 * the address it proposes, with its subject and message. A record with no address on file is
 * refused, and the group action names it rather than guessing one.
 */
export async function sendWithDefaults(base: "invoices" | "soumissions", id: string, label: string) {
  const defaults = await api.get<InvoiceSendDefaults>(`${base}/${id}/send-defaults`);
  if (!defaults.to) throw new ApiError(`${label} : aucune adresse courriel au dossier du client.`, 400);
  return api.post(`${base}/${id}/send`, {
    to: defaults.to,
    ccEmployeeIds: [],
    subject: defaults.subject,
    body: defaults.body,
    mediaAssetIds: [],
    projectDocumentIds: [],
  });
}
