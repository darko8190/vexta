import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, buildQuery } from "@/lib/api";
import type { JobApplicationRecipients, JobPosting, JobPostingStatus, SaveJobPostingValues } from "@/lib/types";

const KEY = ["offres-emplois"];

/**
 * `enabled` is there for the badge on a rail, which is drawn before the section is opened. The
 * endpoint is the owner's, so an employee asking for it takes a 403 — a refusal the screen would
 * then have to explain for a number nobody asked to see.
 */
export function useJobPostingsQuery(status?: JobPostingStatus, enabled = true) {
  return useQuery({
    queryKey: [...KEY, status ?? "tous"],
    queryFn: () => api.get<JobPosting[]>(`offres-emplois${buildQuery({ statut: status })}`),
    enabled,
  });
}

export function useSaveJobPosting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id?: string; values: SaveJobPostingValues }) =>
      id
        ? api.put<JobPosting>(`offres-emplois/${id}`, values)
        : api.post<JobPosting>("offres-emplois", values),
    onSuccess: () => invalidate(queryClient),
  });
}

/**
 * Hangs a file already in the library on a posting.
 *
 * The posting comes back whole rather than just the document: the row shows how many files are
 * attached, and a response carrying only the new one would leave the screen counting.
 */
export function useAddJobPostingDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      mediaAssetId,
      label,
      isPublic = true,
      requiresAcceptance = false,
    }: {
      id: string;
      mediaAssetId: string;
      label?: string | null;
      isPublic?: boolean;
      requiresAcceptance?: boolean;
    }) =>
      api.post<JobPosting>(`offres-emplois/${id}/documents`, {
        mediaAssetId,
        label: label ?? null,
        isPublic,
        requiresAcceptance,
      }),
    onSuccess: () => invalidate(queryClient),
  });
}

export function useUpdateJobPostingDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      documentId,
      ...values
    }: {
      id: string;
      documentId: string;
      label: string | null;
      isPublic: boolean;
      requiresAcceptance: boolean;
    }) => api.put<JobPosting>(`offres-emplois/${id}/documents/${documentId}`, values),
    onSuccess: () => invalidate(queryClient),
  });
}

export function useRemoveJobPostingDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, documentId }: { id: string; documentId: string }) =>
      api.delete<JobPosting>(`offres-emplois/${id}/documents/${documentId}`),
    onSuccess: () => invalidate(queryClient),
  });
}

export function useDeleteJobPosting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`offres-emplois/${id}`),
    onSuccess: () => invalidate(queryClient),
  });
}

/**
 * The public page is invalidated too. A posting marked filled leaves the shop window, so the
 * preview of that window is stale the moment this list changes.
 */
function invalidate(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: KEY });
  void queryClient.invalidateQueries({ queryKey: ["company", "public-page"] });
}

/** Who is told of each job application by default. */
export function useJobApplicationRecipientsQuery(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["offres-emplois", "destinataires"],
    queryFn: () => api.get<JobApplicationRecipients>("offres-emplois/destinataires"),
  });
}

export function useSaveJobApplicationRecipients() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: { emails: string[]; employeeIds: string[] }) =>
      api.put<JobApplicationRecipients>("offres-emplois/destinataires", { ...values, companyEmail: null }),
    onSuccess: (data) => queryClient.setQueryData(["offres-emplois", "destinataires"], data),
  });
}
