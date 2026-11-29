import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface TimeClockDevice {
  id: string;
  name: string;
  location: string | null;
  inactivityMinutes: number;
  isActive: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface TimeClockDeviceValues {
  name: string;
  location: string | null;
  inactivityMinutes: number;
  isActive: boolean;
}

/** A device with the key it opens with, shown once. */
export interface TimeClockKey {
  device: TimeClockDevice;
  key: string;
}

export function useTimeClockDevicesQuery(enabled = true) {
  return useQuery({
    queryKey: ["horodateurs"],
    queryFn: () => api.get<TimeClockDevice[]>("horodateurs"),
    enabled,
  });
}

export function useSaveTimeClockDevice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id?: string; values: TimeClockDeviceValues }) =>
      id
        ? api.put<TimeClockDevice>(`horodateurs/${id}`, values).then((device) => ({ device, key: null as string | null }))
        : api.post<TimeClockKey>("horodateurs", values).then((result) => ({ device: result.device, key: result.key as string | null })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["horodateurs"] }),
  });
}

export function useNewTimeClockKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<TimeClockKey>(`horodateurs/${id}/cle`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["horodateurs"] }),
  });
}

export function useDeleteTimeClockDevice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`horodateurs/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["horodateurs"] }),
  });
}

export function useClockPinQuery(employeeId: string) {
  return useQuery({
    queryKey: ["employees", employeeId, "code-horodateur"],
    queryFn: () => api.get<{ hasCode: boolean }>(`employees/${employeeId}/code-horodateur`),
  });
}

export function useSetClockPin(employeeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pin: string | null) => api.put<{ hasCode: boolean }>(`employees/${employeeId}/code-horodateur`, { pin }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["employees", employeeId, "code-horodateur"] }),
  });
}
