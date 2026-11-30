"use client";

import { GraduationCap, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CreatableSelect } from "@/components/layout/creatable-select";
import { ex } from "@/lib/placeholders";
import { cn } from "@/lib/utils";
import type { JobRequirement } from "@/lib/types";

/** The types offered before a company has named its own. */
export const DEFAULT_REQUIREMENT_TYPES = ["Formation", "Permis", "Carte de compétence", "Certification"];

/**
 * The trainings, licences and cards a posting asks for, each « Obligatoire » or « Fortement
 * recommandé ». The type is free: a company adds the ones its trade uses, and every type
 * already used on its postings is offered again.
 */
export function JobRequirementsField({
  value,
  onChange,
  knownTypes,
}: {
  value: JobRequirement[];
  onChange: (value: JobRequirement[]) => void;
  /** Types already used on the company's other postings. */
  knownTypes: string[];
}) {
  const types = [...new Set([...DEFAULT_REQUIREMENT_TYPES, ...knownTypes, ...value.map((r) => r.type).filter(Boolean)])];
  const set = (index: number, patch: Partial<JobRequirement>) =>
    onChange(value.map((item, at) => (at === index ? { ...item, ...patch } : item)));

  return (
    <div className="space-y-2">
      {value.length === 0 && (
        <p className="text-sm text-muted-foreground">Aucune formation exigée pour ce poste.</p>
      )}
      {value.map((item, index) => (
        <div key={index} className="grid gap-2 rounded-lg border border-border p-2 sm:grid-cols-[11rem_1fr_auto_auto] sm:items-center">
          <CreatableSelect
            id={`job-req-type-${index}`}
            value={item.type}
            onChange={(type) => set(index, { type })}
            options={types}
            emptyLabel="Type"
            addLabel="Ajouter un type"
            addPlaceholder={ex("Carte CCQ")}
          />
          <Input
            aria-label={`Nom de l'exigence ${index + 1}`}
            value={item.name}
            onChange={(event) => set(index, { name: event.target.value })}
            placeholder={ex("SIMDUT 2015")}
            maxLength={150}
          />
          <div role="radiogroup" aria-label="Exigence" className="grid grid-cols-2 gap-1 rounded-lg border border-border p-0.5">
            {[
              { required: true, label: "Obligatoire" },
              { required: false, label: "Recommandé" },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                role="radio"
                aria-checked={item.required === option.required}
                onClick={() => set(index, { required: option.required })}
                className={cn(
                  "rounded-md px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  item.required === option.required
                    ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Retirer l'exigence ${index + 1}`}
            onClick={() => onChange(value.filter((_, at) => at !== index))}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={value.length >= 30}
        onClick={() => onChange([...value, { type: value.at(-1)?.type ?? "Formation", name: "", required: true }])}
      >
        <Plus />
        Ajouter une formation exigée
      </Button>
    </div>
  );
}

/** The requirements as a reader sees them: the required ones first, then the recommended. */
export function JobRequirementsList({ requirements }: { requirements: JobRequirement[] | null | undefined }) {
  const list = requirements ?? [];
  if (list.length === 0) return null;

  const groups = [
    { label: "Obligatoires", items: list.filter((r) => r.required), variant: "default" as const },
    { label: "Fortement recommandées", items: list.filter((r) => !r.required), variant: "secondary" as const },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        <GraduationCap className="size-4 text-muted-foreground" aria-hidden />
        Formations, permis et cartes
      </p>
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-1 text-xs text-muted-foreground">{group.label}</p>
          <ul className="flex flex-wrap gap-1.5">
            {group.items.map((item, index) => (
              <li key={index}>
                <Badge variant={group.variant}>
                  {item.name}
                  <span className="opacity-70">· {item.type}</span>
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
