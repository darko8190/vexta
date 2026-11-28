import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ProjectTaskStatus } from "@/lib/types";

export interface ProjectAssignee {
  employeeId: string;
  name: string;
  jobTitle: string | null;
  /** Set when the person is on the project itself, task or not. */
  assignmentId: string | null;
  role: string | null;
  isFinished: boolean;
  tasks: { id: string; title: string; status: ProjectTaskStatus; viaTeam: string | null }[];
  hours: number;
}

export interface SaveProjectAssignmentValues {
  employeeId: string;
  role: string | null;
  isFinished?: boolean;
}

const key = (projectId: string) => ["projects", projectId, "assignations"];

export function useProjectAssigneesQuery(projectId: string, enabled = true) {
  return useQuery({
    queryKey: key(projectId),
    queryFn: () => api.get<ProjectAssignee[]>(`projects/${projectId}/assignations`),
    enabled,
  });
}

function useRefresh(projectId: string) {
  const queryClient = useQueryClient();
  return (rows?: ProjectAssignee[]) => {
    if (rows) queryClient.setQueryData(key(projectId), rows);
    else void queryClient.invalidateQueries({ queryKey: key(projectId) });
    void queryClient.invalidateQueries({ queryKey: ["projects", "a-assigner"] });
    void queryClient.invalidateQueries({ queryKey: ["moi", "assignations"] });
  };
}

export function useAddProjectAssignment(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (values: SaveProjectAssignmentValues) =>
      api.post<ProjectAssignee[]>(`projects/${projectId}/assignations`, values),
    onSuccess: refresh,
  });
}

export function useUpdateProjectAssignment(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ id, values }: { id: string; values: SaveProjectAssignmentValues }) =>
      api.put<ProjectAssignee[]>(`projects/${projectId}/assignations/${id}`, values),
    onSuccess: refresh,
  });
}

export function useFinishProjectAssignment(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (id: string) => api.post<ProjectAssignee[]>(`projects/${projectId}/assignations/${id}/terminer`, {}),
    onSuccess: refresh,
  });
}

export function useRemoveProjectAssignment(projectId: string) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`projects/${projectId}/assignations/${id}`),
    onSuccess: () => refresh(),
  });
}
