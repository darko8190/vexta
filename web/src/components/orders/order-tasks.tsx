"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { EmployeeSelect } from "@/components/layout/employee-select";
import { useChangeWorkTaskStatus, useDeleteWorkTask, useSaveWorkTask } from "@/hooks/use-work";
import { api, ApiError } from "@/lib/api";
import { formatDateOnly } from "@/lib/dates";
import type { ProjectTask } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The work that prepares a customer order — pick it, assemble it, deliver it — added in line
 * from the order itself. Each one is an ordinary task: it shows in Tâches et horaire and in the
 * assignee's own list.
 */
export function OrderTasks({ orderId, canManage }: { orderId: string; canManage: boolean }) {
  const { data, isLoading } = useQuery({
    queryKey: ["taches", "commande", orderId],
    queryFn: () => api.get<ProjectTask[]>(`taches?commande=${orderId}`),
  });
  const save = useSaveWorkTask();
  const changeStatus = useChangeWorkTaskStatus();
  const remove = useDeleteWorkTask();
  const [title, setTitle] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");

  const tasks = data ?? [];

  async function add() {
    if (!title.trim()) return;
    try {
      await save.mutateAsync({
        values: {
          title: title.trim(),
          description: null,
          status: "AFaire",
          priority: "Normale",
          startDate: null,
          dueDate: dueDate || null,
          estimatedHours: null,
          assignedTeamId: null,
          assigneeIds: assigneeId ? [assigneeId] : [],
          projectId: null,
          customerOrderId: orderId,
        },
      });
      setTitle("");
      setDueDate("");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'ajouter cette tâche.");
    }
  }

  async function toggle(task: ProjectTask) {
    try {
      await changeStatus.mutateAsync({ id: task.id, status: task.status === "Terminee" ? "AFaire" : "Terminee" });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de modifier cette tâche.");
    }
  }

  async function drop(task: ProjectTask) {
    try {
      await remove.mutateAsync(task.id);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de retirer cette tâche.");
    }
  }

  return (
    <div>
      <h3 className="text-sm font-medium text-foreground">Tâches</h3>
      <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
        {isLoading ? (
          <li className="p-3 text-sm text-muted-foreground">Chargement…</li>
        ) : tasks.length === 0 ? (
          <li className="p-3 text-sm text-muted-foreground">Aucune tâche pour préparer cette commande.</li>
        ) : (
          tasks.map((task) => (
            <li key={task.id} className="flex items-center gap-3 p-3">
              <Checkbox
                checked={task.status === "Terminee"}
                aria-label={`${task.title} terminée`}
                onCheckedChange={() => void toggle(task)}
              />
              <div className="min-w-0 flex-1">
                <p className={cn("truncate text-sm", task.status === "Terminee" ? "text-muted-foreground line-through" : "text-foreground")}>
                  {task.title}
                </p>
                {(task.assignees.length > 0 || task.dueDate) && (
                  <p className="text-xs text-muted-foreground">
                    {task.assignees.map((person) => person.name).join(", ")}
                    {task.assignees.length > 0 && task.dueDate ? " · " : ""}
                    {task.dueDate ? `Pour le ${formatDateOnly(task.dueDate)}` : ""}
                  </p>
                )}
              </div>
              {canManage && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Retirer ${task.title}`}
                  disabled={remove.isPending}
                  onClick={() => void drop(task)}
                >
                  <Trash2 />
                </Button>
              )}
            </li>
          ))
        )}
      </ul>

      {canManage && (
        <div className="mt-2 grid gap-2 rounded-lg border border-dashed border-border p-3">
          <Input
            aria-label="Nouvelle tâche"
            placeholder="Préparer, assembler, livrer…"
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void add();
              }
            }}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <EmployeeSelect id={`order-task-assignee-${orderId}`} label="Assignée à" value={assigneeId} onChange={setAssigneeId} />
            <label className="space-y-1">
              <span className="text-sm font-medium">Pour le</span>
              <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
            </label>
          </div>
          <Button type="button" variant="outline" onClick={() => void add()} disabled={!title.trim() || save.isPending}>
            {save.isPending ? <Spinner /> : <Plus />}
            Ajouter la tâche
          </Button>
        </div>
      )}
    </div>
  );
}
