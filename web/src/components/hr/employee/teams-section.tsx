"use client";

import { useState } from "react";
import { ChevronRight, Crown, Plus, UserPlus, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TeamFormSheet } from "@/components/hr/teams-section";
import { rowOpenClassName, rowOpenProps } from "@/components/layout/row-open";
import { useSaveTeam, useTeamsQuery } from "@/hooks/use-hr";
import { ApiError } from "@/lib/api";
import type { EmployeeTeam, TeamRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The teams this person is on, each one opening its own sheet — the same one as in Ressources
 * humaines › Équipes — so a team is read and changed without leaving the file: « Retour »
 * comes back here. Joining a team that exists, or starting one with this person on it, is done
 * from here too.
 */
export function TeamsSection({ employeeId, teams }: { employeeId: string; teams: EmployeeTeam[] }) {
  const { data: allTeams } = useTeamsQuery();
  const save = useSaveTeam();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TeamRecord | undefined>(undefined);

  const records = allTeams ?? [];
  const mine = teams
    .map((team) => ({ team, record: records.find((record) => record.id === team.id) }))
    .sort((a, b) => a.team.name.localeCompare(b.team.name, "fr"));
  const others = records.filter((record) => !record.members.some((member) => member.id === employeeId));

  function openTeam(record: TeamRecord | undefined) {
    setEditing(record);
    setOpen(true);
  }

  async function join(record: TeamRecord) {
    try {
      await save.mutateAsync({
        id: record.id,
        values: {
          name: record.name,
          description: record.description,
          leadEmployeeId: record.leadEmployeeId,
          memberIds: [...record.members.map((member) => member.id), employeeId],
        },
      });
      toast.success(`Ajouté à l'équipe « ${record.name} ».`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'ajouter à cette équipe.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Équipes</h2>
          <p className="text-sm text-muted-foreground">
            Appuyez sur une équipe pour voir sa fiche. Une personne peut être dans plusieurs équipes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" disabled={others.length === 0 || save.isPending} />}
            >
              <UserPlus />
              Ajouter à une équipe
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {others.map((record) => (
                <DropdownMenuItem key={record.id} onClick={() => void join(record)}>
                  {record.name}
                  <span className="ml-auto pl-3 text-xs text-muted-foreground">
                    {record.members.length} membre{record.members.length > 1 ? "s" : ""}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button onClick={() => openTeam(undefined)}>
            <Plus />
            Nouvelle équipe
          </Button>
        </div>
      </div>

      {mine.length === 0 ? (
        <p className="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
          <UsersRound className="size-4 shrink-0" />
          Cette personne n&apos;est dans aucune équipe.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {mine.map(({ team, record }) => (
            <li
              key={team.id}
              {...rowOpenProps(() => openTeam(record), `Ouvrir l'équipe ${team.name}`)}
              className={cn("flex items-start gap-3 rounded-lg border border-border bg-card p-4", rowOpenClassName)}
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                <UsersRound className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">{team.name}</span>
                  {team.isLead && (
                    <Badge>
                      <Crown />
                      Responsable
                    </Badge>
                  )}
                </div>
                {record?.description && (
                  <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{record.description}</p>
                )}
                {record && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {record.members.length} membre{record.members.length > 1 ? "s" : ""}
                    {record.leadName && !team.isLead ? ` · responsable : ${record.leadName}` : ""}
                  </p>
                )}
              </div>
              <ChevronRight className="mt-2 size-4 shrink-0 text-muted-foreground" />
            </li>
          ))}
        </ul>
      )}

      <TeamFormSheet open={open} onOpenChange={setOpen} team={editing} startWith={[employeeId]} />
    </div>
  );
}
