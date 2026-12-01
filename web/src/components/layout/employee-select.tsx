"use client";

import { RequiredMark } from "@/components/ui/required-mark";
import { useQuery } from "@tanstack/react-query";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import type { TaskAssignables } from "@/lib/types";

const NOBODY = "__nobody__";

/** The company's employees, read once and shared by every picker on the page. */
export function useEmployeesQuery(enabled = true) {
  return useQuery({
    queryKey: ["taches", "assignables"],
    queryFn: () => api.get<TaskAssignables>("taches/assignables"),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/** One employee chosen from the company's list, or nobody. */
export function EmployeeSelect({
  id,
  label,
  value,
  onChange,
  fallbackName,
  description,
  emptyLabel = "Aucun",
  required = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** The name to show while the list loads, from the record itself. */
  fallbackName?: string | null;
  description?: string;
  emptyLabel?: string;
  /** Shows the required mark: the form refuses to save without a choice. */
  required?: boolean;
}) {
  const { data } = useEmployeesQuery();
  const employees = data?.employees ?? [];

  return (
    <Field>
      <FieldLabel htmlFor={id}>
        {label}
        {required && <RequiredMark />}
      </FieldLabel>
      <Select
        value={value || NOBODY}
        onValueChange={(next: string | null) => onChange(!next || next === NOBODY ? "" : next)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>
            {(current: string) =>
              !current || current === NOBODY
                ? emptyLabel
                : (employees.find((item) => item.id === current)?.name ?? fallbackName ?? "Chargement…")
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NOBODY}>{emptyLabel}</SelectItem>
          {employees.map((employee) => (
            <SelectItem key={employee.id} value={employee.id}>
              {employee.name}
              {employee.jobTitle ? ` · ${employee.jobTitle}` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  );
}
