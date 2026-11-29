import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, buildQuery } from "@/lib/api";
import { prepareUpload } from "@/lib/compress-upload";
import type { MediaAssetRecord, PagedResult } from "@/lib/types";

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export function useMediaQuery(page: number, search: string) {
  return useQuery({
    queryKey: ["media", page, search],
    queryFn: () =>
      api.get<PagedResult<MediaAssetRecord>>(`media${buildQuery({ page, search })}`),
  });
}

interface UploadUrl {
  objectKey: string;
  uploadUrl: string;
}

/**
 * Four steps: the file is compressed where it already is, the API signs a short-lived URL, the
 * browser PUTs the bytes straight to R2, and only then is the row written. A failed transfer
 * therefore leaves nothing in the library.
 *
 * The encoding has to be settled before the URL is signed — it is part of the signature, and R2
 * rejects a PUT whose headers do not match what was signed.
 */
export function useUploadMedia() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (file: File) => {
      const prepared = await prepareUpload(file);

      const { objectKey, uploadUrl } = await api.post<UploadUrl>("media/upload-url", {
        fileName: file.name,
        contentType: prepared.contentType,
        sizeBytes: prepared.storedSize,
        contentEncoding: prepared.contentEncoding,
      });

      let direct: Response | null = null;
      try {
        direct = await fetch(uploadUrl, {
          method: "PUT",
          body: prepared.body,
          headers: {
            "Content-Type": prepared.contentType,
            ...(prepared.contentEncoding ? { "Content-Encoding": prepared.contentEncoding } : {}),
          },
        });
      } catch {
        // « Failed to fetch »: the bucket refused this origin (its CORS policy) or could not be
        // reached. The API carries the file instead.
        direct = null;
      }

      if (!direct?.ok) {
        const form = new FormData();
        form.append("file", prepared.body, file.name);
        form.append("objectKey", objectKey);
        form.append("contentType", prepared.contentType);
        if (prepared.contentEncoding) form.append("contentEncoding", prepared.contentEncoding);
        const relayed = await fetch("/api/proxy/media/relay", { method: "POST", body: form });
        if (!relayed.ok) {
          const problem = (await relayed.json().catch(() => null)) as { message?: string } | null;
          throw new Error(problem?.message ?? `Le transfert du fichier a échoué (${relayed.status}).`);
        }
      }

      return api.post<MediaAssetRecord>("media/confirm", {
        objectKey,
        fileName: file.name,
        contentType: prepared.contentType,
        sizeBytes: prepared.storedSize,
        originalSizeBytes: prepared.originalSize,
        contentEncoding: prepared.contentEncoding,
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["media"] }),
  });
}

export function useRenameMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, fileName }: { id: string; fileName: string }) =>
      api.patch<MediaAssetRecord>(`media/${id}`, { fileName }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["media"] }),
  });
}

export function useDeleteMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`media/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["media"] }),
  });
}

/** Asked for on demand: the link is short-lived, so it is fetched at the moment of opening. */
export function useMediaLink() {
  return useMutation({
    mutationFn: (id: string) => api.get<{ url: string }>(`media/${id}/link`),
  });
}

/** The signed link of a library file, for showing it. Cached a while: the link outlives the cache. */
export function useMediaUrl(id: string | null | undefined) {
  return useQuery({
    queryKey: ["media", "link", id],
    queryFn: () => api.get<{ url: string }>(`media/${id}/link`).then((result) => result.url),
    enabled: Boolean(id),
    staleTime: 10 * 60_000,
  });
}
