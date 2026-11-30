import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

/** A role the company made: what its people see, and whether they may create, change and delete. */
export interface TenantRole {
  id: string;
  name: string;
  canManage: boolean;
  views: string[];
  /** "/clients:creer", "/clients:modifier", "/clients:supprimer". */
  rights: string[];
  employeeCount: number;
}

export interface SaveTenantRoleValues {
  name: string;
  canManage: boolean;
  views: string[];
  /** "/clients:creer", "/clients:modifier", "/clients:supprimer". */
  rights: string[];
}

/** The menu of the person signed in, when their role is one the company made. */
export interface MyTenantRole {
  id: string | null;
  name: string | null;
  views: string[] | null;
  rights?: string[] | null;
}

export interface LeaveSettings {
  enabled: boolean;
  emails: string[];
  employeeIds: string[];
}

const KEY = ["roles"];

export function useTenantRolesQuery(enabled = true) {
  return useQuery({ queryKey: KEY, queryFn: () => api.get<TenantRole[]>("roles"), enabled });
}

/** Only asked in a company, by its staff: a customer or a personal space has no role here. */
export function useMyTenantRoleQuery() {
  const { user } = useAuth();
  const enabled =
    Boolean(user) &&
    user!.tenantKind !== "Personal" &&
    (user!.role === "TenantUser" || user!.role === "ProjectManager");
  return useQuery({
    queryKey: [...KEY, "moi"],
    queryFn: () => api.get<MyTenantRole>("roles/moi"),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useSaveTenantRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id?: string; values: SaveTenantRoleValues }) =>
      id ? api.put<TenantRole>(`roles/${id}`, values) : api.post<TenantRole>("roles", values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: ["team"] });
    },
  });
}

export function useDeleteTenantRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`roles/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: ["team"] });
    },
  });
}

/** Whether employees may ask for leave, and who is told. Read by the staff's menu too. */
export function useLeaveSettingsQuery() {
  const { user } = useAuth();
  const enabled = Boolean(user) && user!.tenantKind !== "Personal" && user!.role !== "Client" && user!.role !== "SuperAdmin";
  return useQuery({
    queryKey: ["conges", "reglages"],
    queryFn: () => api.get<LeaveSettings>("conges/reglages"),
    enabled: enabled || Boolean(user?.isImpersonating),
    staleTime: 5 * 60_000,
  });
}

export function useSaveLeaveSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: LeaveSettings) => api.put<LeaveSettings>("conges/reglages", values),
    onSuccess: (saved) => queryClient.setQueryData(["conges", "reglages"], saved),
  });
}

/** The name to show for somebody's role: the company role's when theirs is one. */
export function useRoleLabel() {
  const { data } = useTenantRolesQuery();
  return (employee: { role: string; tenantRoleId?: string | null }, fallback: string) =>
    (employee.tenantRoleId && data?.find((role) => role.id === employee.tenantRoleId)?.name) || fallback;
}
