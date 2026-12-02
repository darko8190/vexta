"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import type { MyReview, PublicReview, PublicReviews } from "@/lib/types";

/** Every review of a public product. Anonymous: read through its own public route. */
export function usePublicReviewsQuery(slug: string, productId: string) {
  return useQuery({
    queryKey: ["avis", slug, productId],
    queryFn: async () => {
      const response = await fetch(`/api/public/avis/${encodeURIComponent(slug)}/${encodeURIComponent(productId)}`);
      const text = await response.text();
      const data = text ? JSON.parse(text) : null;
      if (!response.ok) throw new ApiError(data?.message ?? `Les avis n'ont pas pu être lus (code ${response.status}).`, response.status);
      return data as PublicReviews;
    },
  });
}

/** The signed-in person's own review of it, and whether they may write one. */
export function useMyReviewQuery(slug: string, productId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["avis", slug, productId, "mien"],
    queryFn: () =>
      api.get<MyReview>(`boutique/avis/mien?slug=${encodeURIComponent(slug)}&productId=${encodeURIComponent(productId)}`),
    enabled,
  });
}

export interface ReviewDraft {
  rating: number;
  title: string;
  body: string;
  /** The photographs already on the review that stay. */
  keepImageIds: string[];
  photos: Blob[];
}

export function useSaveReview(slug: string, productId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (draft: ReviewDraft) => {
      const form = new FormData();
      form.append("slug", slug);
      form.append("productId", productId);
      form.append("rating", String(draft.rating));
      form.append("title", draft.title);
      form.append("body", draft.body);
      draft.keepImageIds.forEach((id) => form.append("keepImageIds", id));
      draft.photos.forEach((photo, index) => form.append("photos", photo, `photo-${index + 1}.jpg`));

      // No Content-Type header: the browser writes it, with the boundary.
      const response = await fetch("/api/proxy/boutique/avis", { method: "POST", body: form });
      const text = await response.text();
      const data = text ? JSON.parse(text) : null;
      if (!response.ok) throw new ApiError(data?.message ?? `L'avis n'a pas pu être enregistré (code ${response.status}).`, response.status);
      return data as PublicReview;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["avis", slug, productId] }),
  });
}

export function useDeleteReview(slug: string, productId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.delete<void>(`boutique/avis?slug=${encodeURIComponent(slug)}&productId=${encodeURIComponent(productId)}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["avis", slug, productId] }),
  });
}
