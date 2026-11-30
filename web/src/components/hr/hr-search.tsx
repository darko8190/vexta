"use client";

import { Briefcase, GraduationCap, UserSearch, Users, UsersRound } from "lucide-react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { useCandidatesQuery, useCredentialsQuery } from "@/hooks/use-employee-file";
import { useTeamsQuery } from "@/hooks/use-hr";
import { useJobPostingsQuery } from "@/hooks/use-job-postings";
import { useTeamQuery } from "@/hooks/use-team";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

function fold(value: string | null | undefined) {
  return (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("fr");
}

interface Hit {
  key: string;
  label: string;
  detail?: string | null;
  href?: string;
  onOpen?: () => void;
}

/**
 * Everything in Ressources humaines that matches what was typed: employees, candidates,
 * postings, formations and teams, each opening where it lives.
 */
export function HrSearchResults({
  query,
  onOpenSection,
}: {
  query: string;
  /** Opens a section of the page, and a candidate's file when one is named. */
  onOpenSection: (section: string, candidateId?: string) => void;
}) {
  const needle = fold(useDebouncedValue(query, 200).trim());
  const team = useTeamQuery();
  const candidates = useCandidatesQuery(needle);
  const postings = useJobPostingsQuery();
  const credentials = useCredentialsQuery();
  const teams = useTeamsQuery();
  const has = (...values: (string | null | undefined)[]) => values.some((value) => fold(value).includes(needle));

  const groups: { label: string; icon: typeof Users; hits: Hit[]; loading: boolean }[] = [
    {
      label: "Employés",
      icon: Users,
      loading: team.isLoading,
      hits: (team.data?.employees ?? [])
        .filter((e) => has(`${e.firstName} ${e.lastName}`, e.email, e.jobTitle, e.phone))
        .map((e) => ({
          key: e.id,
          label: `${e.firstName} ${e.lastName}`.trim(),
          detail: [e.jobTitle, e.email].filter(Boolean).join(" · "),
          href: `/ressources-humaines/employes/${e.id}`,
        })),
    },
    {
      label: "Candidats",
      icon: UserSearch,
      loading: candidates.isLoading,
      hits: (candidates.data ?? []).map((c) => ({
        key: c.id,
        label: `${c.firstName} ${c.lastName}`.trim(),
        detail: c.jobPostingTitle ?? c.desiredJobTitle,
        onOpen: () => onOpenSection("candidats", c.id),
      })),
    },
    {
      label: "Offres d'emplois",
      icon: Briefcase,
      loading: postings.isLoading,
      hits: (postings.data ?? [])
        .filter((p) => has(p.title, p.category, p.location))
        .map((p) => ({ key: p.id, label: p.title, detail: p.location, onOpen: () => onOpenSection("offres-emplois") })),
    },
    {
      label: "Formations",
      icon: GraduationCap,
      loading: credentials.isLoading,
      hits: (credentials.data ?? [])
        .filter((c) => has(c.name, c.employeeName, c.issuer, c.reference))
        .map((c) => ({ key: c.id, label: c.name, detail: c.employeeName, onOpen: () => onOpenSection("formations") })),
    },
    {
      label: "Équipes",
      icon: UsersRound,
      loading: teams.isLoading,
      hits: (teams.data ?? [])
        .filter((t) => has(t.name, t.description, t.leadName))
        .map((t) => ({ key: t.id, label: t.name, detail: t.leadName, onOpen: () => onOpenSection("equipes") })),
    },
  ];

  const loading = groups.some((group) => group.loading);
  const found = groups.filter((group) => group.hits.length > 0);

  if (!needle) return null;

  return (
    <div className="rounded-lg border border-border bg-card p-3">
      {found.length === 0 ? (
        loading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <p className="text-sm text-muted-foreground">Rien ne correspond à « {query.trim()} ».</p>
        )
      ) : (
        <div className="space-y-4">
          {found.map((group) => (
            <section key={group.label} aria-label={group.label}>
              <h3 className="mb-1 flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                <group.icon className="size-3.5" aria-hidden />
                {group.label} · {group.hits.length}
              </h3>
              <ul>
                {group.hits.slice(0, 8).map((hit) => {
                  const body = (
                    <>
                      <span className="font-medium text-foreground">{hit.label}</span>
                      {hit.detail && <span className="text-muted-foreground"> · {hit.detail}</span>}
                    </>
                  );
                  const className = "block w-full truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted";
                  return (
                    <li key={hit.key}>
                      {hit.href ? (
                        <Link href={hit.href} className={className}>
                          {body}
                        </Link>
                      ) : (
                        <button type="button" onClick={hit.onOpen} className={className}>
                          {body}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
