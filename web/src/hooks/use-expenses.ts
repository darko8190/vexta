import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ExpenseStatus, ExpenseType, ProjectExpense, ProjectExpenseDetail } from "@/lib/types";

export interface ExpenseFormValues {
  name: string;
  description: string | null;
  expenseTypeId: string;
  cost: number | null;
  sellingPrice: number | null;
  spentOn: string | null;
  /** The whole set, in order: what is sent replaces what the expense had. */
  mediaAssetIds: string[];
  /** Optional: the task on this job it belongs to. */
  projectTaskId: string | null;
  /** Charged to the project: goes onto the invoice generated from it. */
  isBillable: boolean;
  /** Only where the project is a field (employee's file, company-wide list): the project, or none. */
  projectId?: string | null;
  /** Only from the company-wide list: who paid it and is to be paid back, or nobody. */
  employeeId?: string | null;
}

/**
 * Both the list and the project's own summary are invalidated by every write: an expense
 * changes a badge and two figures in the cost table, and leaving those stale is how a page ends
 * up showing a total that nothing on screen adds up to.
 */
function invalidate(queryClient: ReturnType<typeof useQueryClient>, projectId: string) {
  queryClient.invalidateQueries({ queryKey: ["projects", projectId, "expenses"] });
  queryClient.invalidateQueries({ queryKey: ["projects", projectId, "summary"] });
  queryClient.invalidateQueries({ queryKey: ["expense-types"] });
  // The company-wide list in Achats reads the same rows under its own key. Without this, an
  // expense filed on a project is missing from the list that is meant to show every one of
  // them, and the only way to see it is to reload the page.
  queryClient.invalidateQueries({ queryKey: ["depenses"] });
}

export function useExpensesQuery(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["projects", projectId, "expenses"],
    queryFn: () => api.get<ProjectExpense[]>(`projects/${projectId}/expenses`),
    enabled: Boolean(projectId) && enabled,
  });
}

/** The expense with its photographs. Their links are signed on the way out and expire. */
export function useExpenseQuery(projectId: string | undefined, id: string | undefined) {
  return useQuery({
    queryKey: ["projects", projectId, "expenses", id],
    queryFn: () => api.get<ProjectExpenseDetail>(`projects/${projectId}/expenses/${id}`),
    enabled: Boolean(projectId) && Boolean(id),
  });
}

export function useSaveExpense(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id?: string; values: ExpenseFormValues }) =>
      id
        ? api.put<ProjectExpenseDetail>(`projects/${projectId}/expenses/${id}`, values)
        : api.post<ProjectExpenseDetail>(`projects/${projectId}/expenses`, values),
    onSuccess: () => invalidate(queryClient, projectId),
  });
}

export function useDeleteExpense(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`projects/${projectId}/expenses/${id}`),
    onSuccess: () => invalidate(queryClient, projectId),
  });
}

export function useExpenseTypesQuery() {
  return useQuery({
    queryKey: ["expense-types"],
    queryFn: () => api.get<ExpenseType[]>("expense-types"),
  });
}

/** Creating a type that already exists returns the existing one rather than failing. */
export function useCreateExpenseType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.post<ExpenseType>("expense-types", { name }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["expense-types"] }),
  });
}

/** Approved, paid back, refused: the office's decision, without touching the figures. */
export function useSetExpenseStatus(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: ExpenseStatus }) =>
      api.patch<ProjectExpenseDetail>(`projects/${projectId}/expenses/${id}/statut`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects", projectId, "expenses"] });
      queryClient.invalidateQueries({ queryKey: ["depenses"] });
    },
  });
}

// ---- An employee's own expenses ----

function invalidateEmployee(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["rh"] });
  queryClient.invalidateQueries({ queryKey: ["projects"] });
  queryClient.invalidateQueries({ queryKey: ["depenses"] });
  queryClient.invalidateQueries({ queryKey: ["expense-types"] });
}

/** What this employee paid themselves, on a project or on none. */
export function useEmployeeExpensesQuery(employeeId: string) {
  return useQuery({
    queryKey: ["rh", "depenses", employeeId],
    queryFn: () => api.get<ProjectExpense[]>(`rh/employes/${employeeId}/depenses`),
  });
}

/** One expense by itself, whatever project it is on — or none. */
export function useExpenseByIdQuery(id: string | undefined) {
  return useQuery({
    queryKey: ["depenses", "une", id],
    queryFn: () => api.get<ProjectExpenseDetail>(`depenses/${id}`),
    enabled: Boolean(id),
  });
}

/** An expense whose project is a field: from an employee's file, or from the company-wide list. */
export function useSaveEmployeeExpense(employeeId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id?: string; values: ExpenseFormValues }) =>
      id
        ? api.put<ProjectExpenseDetail>(`depenses/${id}`, values)
        : employeeId
          ? api.post<ProjectExpenseDetail>(`rh/employes/${employeeId}/depenses`, values)
          : api.post<ProjectExpenseDetail>("depenses", values),
    onSuccess: () => invalidateEmployee(queryClient),
  });
}

export function useDeleteExpenseById() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`depenses/${id}`),
    onSuccess: () => invalidateEmployee(queryClient),
  });
}

export function useSetExpenseStatusById() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: ExpenseStatus }) =>
      api.patch<ProjectExpenseDetail>(`depenses/${id}/statut`, { status }),
    onSuccess: () => invalidateEmployee(queryClient),
  });
}
