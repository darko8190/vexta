"use client";

import { Ban, Mail, Phone } from "lucide-react";
import type { BulkAction } from "@/components/layout/bulk-actions";
import { StatusBoard, type BoardColumn } from "@/components/layout/status-board";
import { useIsOwner } from "@/hooks/use-can-create";
import { storedClientValues } from "@/hooks/use-clients";
import { api, buildQuery } from "@/lib/api";
import { formatClientNumber, type ClientRecord, type ClientStatus } from "@/lib/types";

type Column = ClientStatus | "Bloques";

const COLUMNS: BoardColumn<Column>[] = [
  { key: "Prospect", label: "Prospects" },
  { key: "Client", label: "Clients" },
  { key: "Ancien", label: "Anciens clients" },
  { key: "Bloques", label: "Bloqués", icon: <Ban className="size-3.5 text-destructive" /> },
];

/**
 * The clients, a column per state. Bloqués is the lock rather than a state: dropping there bars
 * the client (the owner's call only), and taking one out lets them back in with the state of the
 * column it lands in.
 */
export function ClientsBoard({ search, bulkActions }: { search: string; bulkActions?: BulkAction<ClientRecord>[] }) {
  const isOwner = useIsOwner();
  const columnOf = (client: ClientRecord): Column => (client.isBlocked ? "Bloques" : client.status);

  return (
    <StatusBoard
      queryKey="clients"
      columns={COLUMNS}
      search={search}
      path={(column, term, paging) =>
        `clients${buildQuery({
          ...paging,
          search: term,
          ...(column === "Bloques" ? { bloques: true } : { statut: column, bloques: false }),
        })}`
      }
      getId={(client) => client.id}
      getTitle={(client) => client.name}
      href={(client) => `/clients/${client.id}`}
      columnOf={columnOf}
      bulkActions={bulkActions}
      // Barring and letting back in are the owner's.
      canMove={(client, target) => isOwner || (target !== "Bloques" && !client.isBlocked)}
      onMove={async (client, target) => {
        if (target === "Bloques") {
          await api.put(`clients/${client.id}/blocage`, { isBlocked: true, reason: null });
          return;
        }
        if (client.isBlocked) await api.put(`clients/${client.id}/blocage`, { isBlocked: false, reason: null });
        if (client.status !== target) await api.put(`clients/${client.id}`, { ...storedClientValues(client), status: target });
      }}
      renderCard={(client) => (
        <>
          <p className="font-mono text-xs text-muted-foreground">{formatClientNumber(client.number)}</p>
          {(client.email || client.phone) && (
            <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
              {client.phone && (
                <p className="flex items-center gap-1.5 truncate">
                  <Phone className="size-3 shrink-0" />
                  {client.phone}
                </p>
              )}
              {client.email && (
                <p className="flex items-center gap-1.5 truncate">
                  <Mail className="size-3 shrink-0" />
                  <span className="truncate">{client.email}</span>
                </p>
              )}
            </div>
          )}
        </>
      )}
    />
  );
}
