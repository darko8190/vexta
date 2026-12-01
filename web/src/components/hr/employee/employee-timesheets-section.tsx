"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { RequiredMark } from "@/components/ui/required-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { ProjectPicker } from "@/components/invoices/project-picker";
import { TimesheetFormSheet } from "@/components/projects/detail/timesheet-form-sheet";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { useEmployeeWeekQuery } from "@/hooks/use-employee-file";
import { formatDateOnly, todayIso } from "@/lib/dates";
import { formatProjectNumber } from "@/lib/types";

function mondayOf(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));

  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function shiftWeek(iso: string, weeks: number): string {
  const date = new Date(`${iso}T00:00:00`);
  date.setDate(date.getDate() + weeks * 7);

  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * The hours this person filed, week by week.
 *
 * Hours still belong to the job they were worked on — the project, its rate and its invoice —
 * so « Ajouter des heures » asks which project first, then opens that project's own form with
 * this person already chosen.
 */
export function EmployeeTimesheetsSection({ employeeId, canEdit = true }: { employeeId: string; canEdit?: boolean }) {
  const [week, setWeek] = useState(() => mondayOf(todayIso()));
  const [choosing, setChoosing] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const { data, isLoading, isError, error, refetch } = useEmployeeWeekQuery(employeeId, week);

  const entries = data?.entries ?? [];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Feuilles de temps</h2>
          <p className="text-sm text-muted-foreground">
            {data
              ? `Semaine du ${formatDateOnly(data.weekStart)} au ${formatDateOnly(data.weekEnd)} · ${data.totalHours.toLocaleString("fr-CA", { maximumFractionDigits: 2 })} h`
              : "Les heures travaillées, semaine par semaine."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Semaine précédente" onClick={() => setWeek(shiftWeek(week, -1))}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setWeek(mondayOf(todayIso()))}>
            Cette semaine
          </Button>
          <Button variant="outline" size="icon" aria-label="Semaine suivante" onClick={() => setWeek(shiftWeek(week, 1))}>
            <ChevronRight />
          </Button>
          {canEdit && (
            <Button
              onClick={() => {
                setProjectId("");
                setChoosing(true);
              }}
            >
              <Plus />
              Ajouter des heures
            </Button>
          )}
        </div>
      </div>

      <Dialog open={choosing} onOpenChange={setChoosing}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sur quel projet ?</DialogTitle>
            <DialogDescription>Les heures se rangent sur le projet où elles ont été travaillées.</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="employee-hours-project">
              Projet
              <RequiredMark />
            </FieldLabel>
            <ProjectPicker id="employee-hours-project" value={projectId} onChange={setProjectId} />
          </Field>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Annuler</DialogClose>
            <Button
              type="button"
              disabled={!projectId}
              onClick={() => {
                setChoosing(false);
                setFormOpen(true);
              }}
            >
              Continuer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {projectId && (
        <TimesheetFormSheet
          key={projectId}
          open={formOpen}
          onOpenChange={setFormOpen}
          projectId={projectId}
          defaultEmployeeId={employeeId}
        />
      )}

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : isError ? (
        <LoadErrorState
          error={error}
          title="Feuilles de temps indisponibles"
          fallback="Les heures de cette semaine n'ont pas pu être chargées."
          onRetry={() => refetch()}
        />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="Aucune heure cette semaine"
          description="Les heures se saisissent sur le projet où elles ont été travaillées. Changez de semaine avec les flèches."
        />
      ) : (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card p-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/projets/${entry.projectId}`}
                    className="font-mono text-sm font-medium text-foreground underline-offset-4 hover:underline"
                  >
                    {formatProjectNumber(entry.projectNumber)}
                  </Link>
                  <span className="truncate text-sm text-muted-foreground">{entry.clientName}</span>
                </div>

                <p className="mt-0.5 text-sm text-muted-foreground">
                  {formatDateOnly(entry.startDate)} · {entry.startTime} – {entry.endTime}
                  {entry.note ? ` · ${entry.note}` : ""}
                </p>
              </div>

              <Badge variant="secondary" className="shrink-0 tabular-nums">
                {entry.hours.toLocaleString("fr-CA", { maximumFractionDigits: 2 })} h
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
