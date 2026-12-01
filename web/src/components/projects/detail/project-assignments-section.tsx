"use client";

import { useState } from "react";
import { Plus, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmployeeSelect } from "@/components/layout/employee-select";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { useCanManage } from "@/hooks/use-can-create";
import {
  useAddProjectAssignment,
  useProjectAssigneesQuery,
  useRemoveProjectAssignment,
  useUpdateProjectAssignment,
  type ProjectAssignee,
} from "@/hooks/use-project-assignments";
import { ApiError } from "@/lib/api";
import { taskStatusLabels } from "@/lib/labels";

function hours(value: number) {
  return `${value.toLocaleString("fr-CA", { maximumFractionDigits: 2 })} h`;
}

/**
 * Who is on the job: the people handed one of its tasks, by name or through a crew, and the
 * people put on the project itself without a task. Somebody can be both.
 */
export function ProjectAssignmentsSection({ projectId }: { projectId: string }) {
  const canManage = useCanManage();
  const { data, isLoading, isError, error, refetch } = useProjectAssigneesQuery(projectId);
  const update = useUpdateProjectAssignment(projectId);
  const remove = useRemoveProjectAssignment(projectId);
  const [adding, setAdding] = useState(false);

  const people = data ?? [];

  async function toggleFinished(person: ProjectAssignee) {
    if (!person.assignmentId) return;
    try {
      await update.mutateAsync({
        id: person.assignmentId,
        values: { employeeId: person.employeeId, role: person.role, isFinished: !person.isFinished },
      });
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Impossible de modifier l'assignation.");
    }
  }

  async function unassign(person: ProjectAssignee) {
    if (!person.assignmentId) return;
    try {
      await remove.mutateAsync(person.assignmentId);
      toast.success(
        person.tasks.length > 0
          ? `${person.name} n'est plus assigné au projet, mais garde ses tâches.`
          : `${person.name} n'est plus assigné au projet.`,
      );
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Impossible de retirer l'assignation.");
    }
  }

  const addButton = canManage ? (
    <Button onClick={() => setAdding(true)}>
      <UserPlus />
      Assigner un employé
    </Button>
  ) : undefined;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Assignations</h2>
          <p className="text-sm text-muted-foreground">
            Les employés sur ce projet, par une tâche ou directement sur le projet.
          </p>
        </div>
        {addButton}
      </div>

      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : isError ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : people.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Personne sur ce projet"
          description="Assignez un employé au projet, ou donnez-lui une tâche dans l'onglet Tâches."
          action={addButton}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employé</TableHead>
                <TableHead>Assigné par</TableHead>
                <TableHead className="text-right">Heures</TableHead>
                {canManage && <TableHead className="w-24 text-right">Terminé</TableHead>}
                {canManage && <TableHead className="w-12" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {people.map((person) => (
                <TableRow key={person.employeeId} className={person.isFinished ? "opacity-60" : undefined}>
                  <TableCell>
                    <span className="font-medium text-foreground">{person.name}</span>
                    {person.jobTitle && <span className="block text-xs text-muted-foreground">{person.jobTitle}</span>}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {person.assignmentId && (
                        <Badge variant="default">Projet{person.role ? ` · ${person.role}` : ""}</Badge>
                      )}
                      {person.tasks.map((task) => (
                        <Badge key={task.id} variant="outline" title={taskStatusLabels[task.status]}>
                          {task.title}
                          {task.viaTeam ? ` (équipe ${task.viaTeam})` : ""}
                          {task.status === "Terminee" ? " ✓" : ""}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{hours(person.hours)}</TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      {person.assignmentId && (
                        <Checkbox
                          checked={person.isFinished}
                          aria-label={`Assignation de ${person.name} terminée`}
                          onCheckedChange={() => void toggleFinished(person)}
                        />
                      )}
                    </TableCell>
                  )}
                  {canManage && (
                    <TableCell>
                      {person.assignmentId && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Retirer ${person.name} du projet`}
                          disabled={remove.isPending}
                          onClick={() => void unassign(person)}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {adding && (
        <AddAssignmentDialog
          projectId={projectId}
          taken={people.filter((person) => person.assignmentId).map((person) => person.employeeId)}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}

function AddAssignmentDialog({ projectId, taken, onClose }: { projectId: string; taken: string[]; onClose: () => void }) {
  const add = useAddProjectAssignment(projectId);
  const [employeeId, setEmployeeId] = useState("");
  const [role, setRole] = useState("");

  async function submit() {
    if (!employeeId) return;
    if (taken.includes(employeeId)) {
      toast.error("Cet employé est déjà assigné au projet.");
      return;
    }
    try {
      await add.mutateAsync({ employeeId, role: role.trim() || null });
      toast.success("Employé assigné au projet.");
      onClose();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Impossible d'assigner cet employé.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Assigner un employé</DialogTitle>
          <DialogDescription>
            L&apos;employé voit le projet dans ses assignations, sans qu&apos;une tâche lui soit donnée.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 px-4">
          <EmployeeSelect id="assignment-employee" label="Employé" value={employeeId} onChange={setEmployeeId} emptyLabel="Choisir…" required />
          <Field>
            <FieldLabel htmlFor="assignment-role">Rôle sur le projet</FieldLabel>
            <Input
              id="assignment-role"
              value={role}
              maxLength={100}
              placeholder="Contremaître, aide…"
              onChange={(event) => setRole(event.target.value)}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button onClick={() => void submit()} disabled={!employeeId || add.isPending}>
            {add.isPending ? <Spinner /> : <Plus />}
            Assigner
          </Button>
          <DialogClose render={<Button type="button" variant="outline" />}>Annuler</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
