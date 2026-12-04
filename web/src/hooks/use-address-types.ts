import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AddressCustomType } from "@/lib/types";

/** The company's own kinds of client address, beside Facturation, Livraison and Siège social. */
export function useAddressTypesQuery() {
  return useQuery({
    queryKey: ["types-adresses"],
    queryFn: () => api.get<AddressCustomType[]>("types-adresses"),
  });
}

/** Adds a kind from the address form. A name already on the list hands back that kind. */
export function useCreateAddressType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.post<AddressCustomType>("types-adresses", { name }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["types-adresses"] }),
  });
}

/** Refused by the API while an address still uses the kind. */
export function useDeleteAddressType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`types-adresses/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["types-adresses"] }),
  });
}
