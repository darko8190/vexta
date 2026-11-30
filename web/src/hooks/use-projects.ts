import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, buildQuery } from "@/lib/api";
import type {
  PagedResult,
  ProjectRecord,
  ProjectStatus,
  ProjectSummary,
  RecurrenceUnit,
} from "@/lib/types";

export interface ProjectFormValues {
  clientId: string;
  poNumber?: string | null;
  description?: string;
  status: ProjectStatus;
  startDate?: string | null;
  endDate?: string | null;
  budget?: number | null;
  /** Omitted on a new project means "take the client's answer". */
  isTaxExempt?: boolean | null;
  /** Null leaves the company's default policy to answer for this job. */
  pricePolicyId?: string | null;
  clientAddressId?: string | null;
  sameAddressAsClient: boolean;
  /** Ignored by the server when sameAddressAsClient is true. */
  siteAddressId?: string | null;
  /** Which of the client's assets the job is on. Has to be one of theirs — the server checks. */
  clientAssetId?: string | null;
  categoryId?: string | null;
  /** Has to sit under categoryId; dropped by the server without one. */
  subCategoryId?: string | null;
  wageClassificationId?: string | null;
  /** Both have to be contacts of clientId — the server checks. */
  contactId?: string | null;
  billingContactId?: string | null;
  /** Null or 0 for a one-off job. */
  recurrenceEvery?: number | null;
  recurrenceUnit?: RecurrenceUnit;
  recurrenceEndDate?: string | null;
  /** On creation only: start from this project template's lines. */
  templateId?: string | null;
  priorityId?: string | null;
  responsibleEmployeeId?: string | null;
  estimatedHours?: number | null;
  /** On creation only: the job's tasks, each with the one person it goes to. */
  tasks?: { description: string; employeeId: string | null; estimatedHours?: number | null }[];
  /** The template's tasks are already in `tasks`: the server does not add them again. */
  templateTasksIncluded?: boolean;
}

export function useProjectsQuery(
  page: number,
  search: string,
  clientId?: string,
  status?: ProjectStatus,
  clientAssetId?: string,
  /** Column filters, already as query parameters (see filtersToQuery). */
  filters: Record<string, string> = {},
) {
  return useQuery({
    queryKey: ["projects", page, search, clientId, status, clientAssetId, filters],
    queryFn: () =>
      api.get<PagedResult<ProjectRecord>>(
        `projects${buildQuery({ page, search, clientId, status, clientAssetId, ...filters })}`,
      ),
    placeholderData: (previous) => previous,
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ProjectFormValues) => api.post<ProjectRecord>("projects", values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

/** A new project with the same information and tasks, nothing attached. */
export function useDuplicateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<ProjectRecord>(`projects/${id}/dupliquer`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id: string; values: ProjectFormValues }) =>
      api.put<ProjectRecord>(`projects/${id}`, values),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["projects"] }),
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`projects/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

export function useProjectQuery(id: string | undefined) {
  return useQuery({
    queryKey: ["projects", id],
    queryFn: () => api.get<ProjectRecord>(`projects/${id}`),
    enabled: Boolean(id),
  });
}

/**
 * The badges and the money for one project, in one request. Invalidated by anything that
 * changes a count or an amount — an expense saved, an invoice raised — so the rail and the cost
 * table never disagree with the section someone is looking at.
 */
export function useProjectSummaryQuery(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["projects", id, "summary"],
    queryFn: () => api.get<ProjectSummary>(`projects/${id}/summary`),
    enabled: Boolean(id) && enabled,
  });
}
