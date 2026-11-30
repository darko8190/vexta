import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** « Bloc » is one of the dashboard's own sections, kept as a widget so it can be moved. */
export type WidgetKind = "Statistique" | "Graphique" | "Image" | "Note" | "Liens" | "Tableau" | "Bloc";
export type WidgetSize = "Petit" | "Moyen" | "Large" | "Grand";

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
  /** Tableau: which records, how many rows, which columns. */
  table?: string;
  rows?: number;
  columns?: string[];
  /** Bloc: the section's key, and whether it was taken off the board. */
  block?: string;
  hidden?: boolean;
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

/** One tile of the board as the edit mode saves it. A known id keeps its row. */
export interface DispositionItem {
  id: string | null;
  kind: WidgetKind;
  title: string | null;
  settings: WidgetSettings;
  size: WidgetSize;
}

/** The whole board in one save: what is listed stays in that order, the rest goes. */
export function useSaveDashboardDisposition() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (items: DispositionItem[]) => api.put<DashboardWidget[]>("widgets/disposition", { items }),
    onSuccess: (widgets) => queryClient.setQueryData(KEY, widgets),
  });
}
