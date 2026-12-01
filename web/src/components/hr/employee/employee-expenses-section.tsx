"use client";

import { useState } from "react";
import Link from "next/link";
import { MoreHorizontal, Paperclip, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { rowOpenClassName, rowOpenProps } from "@/components/layout/row-open";
import { ExpenseFormSheet } from "@/components/projects/detail/expense-form-sheet";
import {
  useDeleteExpenseById,
  useEmployeeExpensesQuery,
  useSetExpenseStatusById,
} from "@/hooks/use-expenses";
import { ApiError } from "@/lib/api";
import { formatDateOnly } from "@/lib/dates";
import { expenseStatusBadgeVariant, expenseStatusLabels } from "@/lib/labels";
import { formatAmount } from "@/lib/money";
import type { ExpenseStatus, ProjectExpense } from "@/lib/types";
import { cn } from "@/lib/utils";

const statuses = Object.keys(expenseStatusLabels) as ExpenseStatus[];

/**
 * What this person paid out of their own pocket, to be paid back: the same expenses as a
 * project's, except that the project is optional — the parking downtown belongs to no job.
 * Those filed on a project also show on that project's tab.
 */
export function EmployeeExpensesSection({ employeeId, canDecide }: { employeeId: string; canDecide: boolean }) {
  const { data, isLoading, isError, error, refetch } = useEmployeeExpensesQuery(employeeId);
  const remove = useDeleteExpenseById();
  const setStatus = useSetExpenseStatusById();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectExpense | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<ProjectExpense | undefined>(undefined);

  const items = data ?? [];
  const owed = items
    .filter((expense) => expense.status === "Approuvee" || expense.status === "AApprouver")
    .reduce((sum, expense) => sum + (expense.cost ?? 0), 0);

  function open(expense: ProjectExpense | undefined) {
    setEditing(expense);
    setFormOpen(true);
  }

  async function changeStatus(expense: ProjectExpense, status: ExpenseStatus) {
    try {
      await setStatus.mutateAsync({ id: expense.id, status });
      toast.success(`Dépense ${expenseStatusLabels[status].toLowerCase()}.`);
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Impossible de changer l'état.");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await remove.mutateAsync(deleteTarget.id);
      toast.success("Dépense supprimée.");
      setDeleteTarget(undefined);
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Impossible de supprimer cette dépense.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Dépenses</h2>
          <p className="text-sm text-muted-foreground">
            {items.length > 0 && owed > 0
              ? `${formatAmount(owed)} reste à rembourser (à approuver ou approuvé).`
              : "Ce que cette personne a payé et qui lui est remboursé, sur un projet ou non."}
          </p>
        </div>
        <Button onClick={() => open(undefined)}>
          <Plus />
          Nouvelle dépense
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : isError ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="Aucune dépense"
          description="Un stationnement, un outil acheté en route, un cours payé d'avance : ajoutez-le pour le rembourser."
        />
      ) : (
        <ul className="space-y-2">
          {items.map((expense) => (
            <li
              key={expense.id}
              {...rowOpenProps(() => open(expense), `Ouvrir la dépense ${expense.name}`)}
              className={cn("flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3", rowOpenClassName)}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">{expense.name}</span>
                  <Badge variant="secondary">{expense.expenseTypeName}</Badge>
                  {expense.photoCount > 0 && (
                    <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
                      <Paperclip className="size-3" />
                      {expense.photoCount}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {expense.spentOn ? formatDateOnly(expense.spentOn) : "Sans date"}
                  {" · "}
                  {expense.projectId ? (
                    <Link href={`/projets/${expense.projectId}`} className="underline-offset-4 hover:underline">
                      P-{String(expense.projectNumber).padStart(4, "0")}
                      {expense.clientName ? ` · ${expense.clientName}` : ""}
                    </Link>
                  ) : (
                    "Sans projet"
                  )}
                </p>
              </div>
              <span className="font-medium tabular-nums text-foreground">
                {expense.cost != null ? formatAmount(expense.cost) : "—"}
              </span>
              {canDecide ? (
                <Select value={expense.status} onValueChange={(value) => value && void changeStatus(expense, value as ExpenseStatus)}>
                  <SelectTrigger size="sm" className="min-w-32" aria-label={`État de ${expense.name}`}>
                    <SelectValue>{(value: ExpenseStatus) => expenseStatusLabels[value]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {statuses.map((status) => (
                      <SelectItem key={status} value={status}>
                        {expenseStatusLabels[status]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Badge variant={expenseStatusBadgeVariant[expense.status]}>{expenseStatusLabels[expense.status]}</Badge>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions pour ${expense.name}`} />}>
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => open(expense)}>
                    <Pencil />
                    Modifier
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(expense)}>
                    <Trash2 />
                    Supprimer
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}

      <ExpenseFormSheet
        key={`${editing?.id ?? "nouvelle"}-${formOpen}`}
        open={formOpen}
        onOpenChange={setFormOpen}
        employeeId={employeeId}
        expense={editing}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => !next && setDeleteTarget(undefined)}
        title="Supprimer cette dépense ?"
        description={`« ${deleteTarget?.name} » sera supprimée. Les photos restent dans votre bibliothèque.`}
        onConfirm={confirmDelete}
        pending={remove.isPending}
      />
    </div>
  );
}
