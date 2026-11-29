import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type WidgetKind = "Statistique" | "Graphique" | "Image" | "Note" | "Liens";
export type WidgetSize = "Petit" | "Moyen" | "Grand";

export interface WidgetLink {
  label: string;
  href: string;
}

/** What each kind keeps. Every field is optional: a widget is saved as it is being built. */
export interface WidgetSettings {
  /** Statistique: the figure's key. */
  metric?: string;
  /** Graphique: the series' key, and bars or a line. */
  series?: string;
  chart?: "barres" | "ligne";
  months?: number;
  /** Image: a file of the library, a caption, a link to open. */
  mediaAssetId?: string;
  caption?: string;
  href?: string;
  /** Note. */
  text?: string;
  /** Liens. */
  links?: WidgetLink[];
}

export interface DashboardWidget {
  id: string;
  kind: WidgetKind;
  title: string | null;
  settings: WidgetSettings;
  size: WidgetSize;
  sortOrder: number;
}

export interface SaveWidgetValues {
  kind: WidgetKind;
  title: string | null;
  settings: WidgetSettings;
  size: WidgetSize;
}

const KEY = ["widgets"];

export function useDashboardWidgetsQuery() {
  return useQuery({ queryKey: KEY, queryFn: () => api.get<DashboardWidget[]>("widgets") });
}

export function useSaveDashboardWidget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id?: string; values: SaveWidgetValues }) =>
      id ? api.put<DashboardWidget>(`widgets/${id}`, values) : api.post<DashboardWidget>("widgets", values),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeleteDashboardWidget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`widgets/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useReorderDashboardWidgets() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api.put<void>("widgets/ordre", { ids }),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData<DashboardWidget[]>(KEY);
      if (previous) {
        queryClient.setQueryData(
          KEY,
          ids.map((id) => previous.find((widget) => widget.id === id)).filter(Boolean),
        );
      }
      return { previous };
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) queryClient.setQueryData(KEY, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}
