"use client";

import { useMyAssignmentsQuery } from "@/hooks/use-my-work";
import { useProjectTasksQuery } from "@/hooks/use-project-tasks";
import { useMyPunchQuery } from "@/hooks/use-timesheets";

/**
 * The task my work on a project goes to by default: the one my running punch is on, else the
 * one of this project I am assigned to and have not finished. Null when the project has no
 * tasks, so nothing asks for one.
 */
export function useWorkTask(projectId: string) {
  const { data: tasks } = useProjectTasksQuery(projectId);
  const { data: punch } = useMyPunchQuery(projectId);
  const { data: mine } = useMyAssignmentsQuery();

  const list = tasks ?? [];
  const inProject = (id: string | null | undefined) => (id && list.some((task) => task.id === id) ? id : null);

  const assigned = (mine?.assignments ?? []).find(
    (assignment) => assignment.projectId === projectId && assignment.status !== "Terminee",
  )?.id;

  return {
    hasTasks: list.length > 0,
    defaultTaskId: inProject(punch?.projectTaskId) ?? inProject(assigned) ?? null,
  };
}
