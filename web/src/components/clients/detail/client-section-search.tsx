"use client";

import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/empty-state";
import { SearchInput } from "@/components/layout/search-input";

/** The search over one list of a client's file (its contacts, projects, invoices…). */
export function ClientSectionSearch({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="mb-4">
      <SearchInput value={value} onChange={onChange} placeholder={placeholder} className="sm:w-80" />
    </div>
  );
}

/**
 * Nothing matched the search. Not the section's own empty state: "Aucun projet" would say this
 * client has none, when they only have none that match.
 */
export function ClientSectionNoMatch({ search, onClear }: { search: string; onClear: () => void }) {
  return (
    <EmptyState
      icon={SearchX}
      title="Aucun résultat"
      description={`Rien ne correspond à « ${search.trim()} ».`}
      action={
        <Button variant="outline" onClick={onClear}>
          Effacer la recherche
        </Button>
      }
    />
  );
}

function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("fr-CA");
}

/**
 * For a list read whole (contacts, assets, forms sent): every word typed is somewhere in the
 * row, accents and case ignored, so « gaetan plomb » finds Gaétan, Plomberie Roy.
 */
export function matchesSearch(search: string, values: (string | number | null | undefined)[]): boolean {
  const words = fold(search).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold(values.filter((value) => value != null && value !== "").join(" "));
  return words.every((word) => haystack.includes(word));
}
