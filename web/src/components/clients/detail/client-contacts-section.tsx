"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, MoreHorizontal, Pencil, Phone, Plus, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { EmptyState } from "@/components/layout/empty-state";
import { ClientContactFormSheet } from "@/components/clients/detail/client-contact-form-sheet";
import { useClientContactsQuery, useDeleteClientContact } from "@/hooks/use-clients";
import { ApiError } from "@/lib/api";
import type { ClientContact } from "@/lib/types";
import { rowOpenClassName, rowOpenProps } from "@/components/layout/row-open";
import { cn } from "@/lib/utils";
import { ClientSectionNoMatch, ClientSectionSearch, matchesSearch } from "@/components/clients/detail/client-section-search";

export function ClientContactsSection({ clientId }: { clientId: string }) {
  const router = useRouter();
  const { data, isLoading, isError, isPlaceholderData, error: loadError, refetch } = useClientContactsQuery(clientId);
  const remove = useDeleteClientContact(clientId);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ClientContact | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<ClientContact | undefined>(undefined);
  const [search, setSearch] = useState("");
  const shown = (data ?? []).filter((contact) =>
    matchesSearch(search, [
      contact.firstName,
      contact.lastName,
      contact.role,
      contact.phone,
      contact.email,
      contact.notes,
      contact.linkedClientName,
    ]),
  );

  function openCreate() {
    setEditing(undefined);
    setFormOpen(true);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await remove.mutateAsync(deleteTarget.id);
      toast.success("Contact supprimé.");
      setDeleteTarget(undefined);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de supprimer ce contact.");
    }
  }

  const addButton = (
    <Button size="sm" onClick={openCreate}>
      <Plus />
      Nouveau contact
    </Button>
  );

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Contacts</h2>
          <p className="text-sm text-muted-foreground">
            Les autres personnes à joindre chez ce client.
          </p>
        </div>
        {addButton}
      </div>

      {(data?.length ?? 0) > 0 && (
        <ClientSectionSearch value={search} onChange={setSearch} placeholder="Rechercher un contact…" />
      )}

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : isError && (!data || isPlaceholderData) ? (
        /* An error is not an empty list. "Aucun contact" after a failed request tells someone
           this client has nobody to call, when the list was simply not read.
           And `isError` alone is too wide: a failed background refetch keeps it true over rows
           that are still right, so the panel only wins with nothing read at all (`!data`) or rows
           left over from another query key (`isPlaceholderData`). */
        <LoadErrorState
          error={loadError}
          title="Contacts indisponibles"
          fallback="Les contacts de ce client n'ont pas pu être chargés."
          onRetry={() => refetch()}
        />
      ) : !data || data.length === 0 ? (
        <EmptyState
          icon={UserRound}
          title="Aucun contact additionnel"
          description="Le contact principal est sur la fiche. Ajoutez ici la comptabilité, un contremaître, toute autre personne à joindre."
          action={addButton}
        />
      ) : shown.length === 0 ? (
        <ClientSectionNoMatch search={search} onClear={() => setSearch("")} />
      ) : (
        /* Cards rather than a table: five fields per person read badly in columns on a phone. */
        <ul className="space-y-2">
          {shown.map((contact) => (
            <li
              key={`${contact.id}-${contact.isReverse ? "inverse" : "direct"}`}
              {...rowOpenProps(
                () =>
                  contact.isReverse && contact.linkedClientId
                    ? router.push(`/clients/${contact.linkedClientId}`)
                    : (setEditing(contact), setFormOpen(true)),
                contact.isReverse ? "Ouvrir la fiche du client" : "Ouvrir la fiche",
              )}
              className={cn("flex items-start gap-3 rounded-lg border border-border bg-card p-3", rowOpenClassName)}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium text-foreground">
                    {contact.firstName} {contact.lastName}
                  </span>
                  {contact.role && (
                    <span className="text-sm text-muted-foreground">· {contact.role}</span>
                  )}
                  {contact.isReverse ? (
                    <Badge variant="outline">Vous a comme contact</Badge>
                  ) : (
                    contact.linkedClientId && (
                      <Link
                        href={`/clients/${contact.linkedClientId}`}
                        className="text-xs text-muted-foreground underline-offset-4 hover:underline"
                      >
                        Client · {contact.linkedClientName}
                      </Link>
                    )
                  )}
                </div>

                <div className="mt-1 flex flex-col gap-1 text-sm text-muted-foreground sm:flex-row sm:gap-4">
                  {contact.phone && (
                    <a href={`tel:${contact.phone}`} className="inline-flex items-center gap-1.5 hover:text-foreground">
                      <Phone className="size-3.5 shrink-0" />
                      {contact.phone}
                    </a>
                  )}
                  {contact.email && (
                    <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-1.5 truncate hover:text-foreground">
                      <Mail className="size-3.5 shrink-0" />
                      <span className="truncate">{contact.email}</span>
                    </a>
                  )}
                </div>

                {contact.notes && (
                  <p className="mt-2 text-sm text-muted-foreground">{contact.notes}</p>
                )}
              </div>

              {!contact.isReverse && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions pour ${contact.firstName} ${contact.lastName}`} />}>
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => {
                      setEditing(contact);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil />
                    Modifier
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(contact)}>
                    <Trash2 />
                    Supprimer
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              )}
            </li>
          ))}
        </ul>
      )}

      <ClientContactFormSheet
        clientId={clientId}
        open={formOpen}
        onOpenChange={setFormOpen}
        contact={editing}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(undefined)}
        title="Supprimer ce contact ?"
        description={`${deleteTarget?.firstName} ${deleteTarget?.lastName} sera retiré de ce client.`}
        onConfirm={confirmDelete}
        pending={remove.isPending}
      />
    </div>
  );
}
