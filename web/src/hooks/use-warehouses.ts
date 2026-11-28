import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface Warehouse {
  id: string;
  name: string;
  code: string | null;
  companyLocationId: string | null;
  address: string | null;
  notes: string | null;
  isDefault: boolean;
  isActive: boolean;
  productCount: number;
  units: number;
  stockValue: number;
}

export interface SaveWarehouseValues {
  name: string;
  code: string | null;
  companyLocationId: string | null;
  notes: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface WarehouseProduct {
  id: string;
  number: number;
  code: string | null;
  title: string;
  unit: string | null;
  binLocation: string | null;
  quantityOnHand: number;
  minimumQuantity: number | null;
  purchasePrice: number | null;
}

const KEY = ["entrepots"];

export function useWarehousesQuery() {
  return useQuery({ queryKey: KEY, queryFn: () => api.get<Warehouse[]>("entrepots"), staleTime: 60 * 1000 });
}

export function useWarehouseProductsQuery(id: string | null) {
  return useQuery({
    queryKey: [...KEY, id, "produits"],
    queryFn: () => api.get<WarehouseProduct[]>(`entrepots/${id}/produits`),
    enabled: Boolean(id),
  });
}

export function useSaveWarehouse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }: { id?: string; values: SaveWarehouseValues }) =>
      id ? api.put<Warehouse>(`entrepots/${id}`, values) : api.post<Warehouse>("entrepots", values),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeleteWarehouse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`entrepots/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
}
