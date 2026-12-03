import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { OrdersPause, PlatformSettings } from "@/lib/types";

export interface UpdatePlatformSettingsValues {
  mailgunApiKey?: string;
  mailgunDomain?: string;
  mailgunFromEmail?: string;
  mailgunFromName?: string;
  mailgunRegion?: string;
  stripeSecretKey?: string;
  stripePublishableKey?: string;
  stripeWebhookSecret?: string;
  /** The Connect endpoint's secret, which is not the same one as above. */
  stripeConnectWebhookSecret?: string;
  r2AccountId?: string;
  r2AccessKeyId?: string;
  r2SecretAccessKey?: string;
  r2Bucket?: string;
  /** An empty string clears it; omitting it leaves the stored value alone. */
  r2PublicBaseUrl?: string;
  /** Reads a photographed receipt. The one key that is billed per use. */
  anthropicApiKey?: string;
}

export function usePlatformSettingsQuery() {
  return useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => api.get<PlatformSettings>("admin/settings"),
  });
}

export function useUpdatePlatformSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: UpdatePlatformSettingsValues) => api.put<void>("admin/settings", values),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "settings"] }),
  });
}

/**
 * Sends a real message. Mailgun can accept a key and still refuse the sending domain, so only
 * an actual send tells the super admin whether invitations will go out.
 */
export function useSendTestEmail() {
  return useMutation({
    mutationFn: (toEmail: string | null) =>
      api.post<{ message: string }>("admin/settings/mailgun/test", { toEmail }),
  });
}

/** Checks the stored R2 credentials against the bucket before anyone depends on them. */
export function useTestR2() {
  return useMutation({
    mutationFn: () => api.post<{ message: string }>("admin/settings/r2/test"),
  });
}


/** Whether ordering is paused for every company. */
export function useOrdersPauseQuery() {
  return useQuery({
    queryKey: ["admin", "orders-pause"],
    queryFn: () => api.get<OrdersPause>("admin/commandes/pause"),
  });
}

export function useSetOrdersPause() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (paused: boolean) => api.put<OrdersPause>("admin/commandes/pause", { paused }),
    onSuccess: (data) => queryClient.setQueryData(["admin", "orders-pause"], data),
  });
}
