/**
 * What a quote request is about — an asset, an address, or both — read from its « Objet de la
 * demande » answer, and the questions that go with each. The API drops the answers to the
 * questions hidden here, so the two must agree: see RequestSubject in the API.
 */
export const SUBJECT_ASSET = "Actif";
export const SUBJECT_ADDRESS = "Adresse";

const ADDRESS_TARGETS = new Set([
  "AdresseRue",
  "AdresseComplement",
  "AdresseVille",
  "AdresseProvince",
  "AdresseCodePostal",
  "AdressePays",
]);

export function readSubject(value: string | undefined): { asset: boolean; address: boolean } {
  const parts = (value ?? "").split(",").map((part) => part.trim());
  return { asset: parts.includes(SUBJECT_ASSET), address: parts.includes(SUBJECT_ADDRESS) };
}

/**
 * The questions to show given the answers so far. A form without an « Objet de la demande »
 * question shows them all; one with it shows the asset question and the address questions only
 * once what the request is about says so.
 */
export function visibleFields<T extends { id: string; type: string; target?: string | null }>(
  fields: T[],
  answers: Record<string, string>,
): T[] {
  const subjectField = fields.find((field) => field.type === "ObjetDemande");
  if (!subjectField) return fields;
  const subject = readSubject(answers[subjectField.id]);
  return fields.filter((field) => {
    if (field.type === "ActifClient") return subject.asset;
    if (ADDRESS_TARGETS.has(field.target ?? "")) return subject.address;
    return true;
  });
}
