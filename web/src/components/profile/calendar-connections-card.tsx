"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, api } from "@/lib/api";

type Provider = "Google" | "Microsoft";

interface CalendarStatus {
  provider: Provider;
  available: boolean;
  connected: boolean;
  accountEmail: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
}

const names: Record<Provider, string> = { Google: "Google Agenda", Microsoft: "Outlook (Microsoft)" };

const outcomes: Record<string, { ok: boolean; text: string }> = {
  connecte: { ok: true, text: "Agenda connecté. Vos quarts y sont ajoutés." },
  "erreur-synchro": { ok: false, text: "Agenda connecté, mais la première mise à jour a échoué. Elle sera retentée." },
  annule: { ok: false, text: "Connexion annulée." },
  expire: { ok: false, text: "La demande a expiré. Recommencez la connexion." },
  erreur: { ok: false, text: "La connexion n'a pas abouti. Réessayez." },
};

const when = new Intl.DateTimeFormat("fr-CA", { dateStyle: "medium", timeStyle: "short" });

/**
 * The person's own Google or Outlook calendar, linked in one click so their shifts appear in it.
 * Vexta writes the events and keeps them current; nothing is read back from the calendar.
 */
export function CalendarConnectionsCard() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["agenda"],
    queryFn: () => api.get<CalendarStatus[]>("agenda"),
  });
  const [disconnecting, setDisconnecting] = useState<Provider | null>(null);

  // Back from Google or Microsoft: say how it went, once, and clean the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const outcome = url.searchParams.get("agenda");
    if (!outcome) return;
    const said = outcomes[outcome] ?? outcomes.erreur;
    if (said.ok) toast.success(said.text);
    else toast.error(said.text);
    url.searchParams.delete("agenda");
    window.history.replaceState(window.history.state, "", url.toString());
  }, []);

  const connect = useMutation({
    mutationFn: (provider: Provider) => api.post<{ url: string }>(`agenda/${provider}/connecter`),
    onSuccess: (result) => {
      window.location.href = result.url;
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : "La connexion n'a pas pu commencer."),
  });

  const syncNow = useMutation({
    mutationFn: (provider: Provider) => api.post<CalendarStatus>(`agenda/${provider}/synchroniser`),
    onSuccess: (status) => {
      queryClient.invalidateQueries({ queryKey: ["agenda"] });
      if (status.lastError) toast.error(status.lastError);
      else toast.success("Agenda mis à jour.");
    },
    onError: () => toast.error("La mise à jour n'a pas pu se faire."),
  });

  const disconnect = useMutation({
    mutationFn: (provider: Provider) => api.delete<void>(`agenda/${provider}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agenda"] });
      toast.success("Agenda déconnecté. Les quarts ajoutés par Vexta en ont été retirés.");
      setDisconnecting(null);
    },
    onError: () => toast.error("La déconnexion n'a pas pu se faire."),
  });

  const offered = data?.filter((status) => status.available || status.connected) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="size-4" />
          Agendas
        </CardTitle>
        <CardDescription>
          Connectez votre agenda Google ou Outlook : vos quarts de travail y apparaissent et restent à jour
          tout seuls. Vexta n&apos;y ajoute que vos quarts et ne lit pas le reste de votre agenda.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : offered.length === 0 ? (
          <p className="text-sm text-muted-foreground">La connexion d&apos;agenda n&apos;est pas encore offerte.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {offered.map((status) => (
              <li key={status.provider} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                    {names[status.provider]}
                    {status.connected && (
                      <Badge variant={status.lastError ? "destructive" : "secondary"}>
                        {status.lastError ? "À vérifier" : "Connecté"}
                      </Badge>
                    )}
                  </p>
                  {status.connected && (
                    <p className="mt-0.5 break-all text-xs text-muted-foreground">
                      {status.accountEmail ?? "Compte connecté"}
                      {status.lastSyncedAt && ` · mis à jour ${when.format(new Date(status.lastSyncedAt))}`}
                    </p>
                  )}
                  {status.lastError && <p className="mt-1 text-xs text-destructive">{status.lastError}</p>}
                </div>
                {status.connected ? (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => syncNow.mutate(status.provider)}
                      disabled={syncNow.isPending}
                    >
                      {syncNow.isPending && syncNow.variables === status.provider ? <Spinner /> : <RefreshCw />}
                      Mettre à jour
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setDisconnecting(status.provider)}>
                      Déconnecter
                    </Button>
                  </div>
                ) : (
                  <Button size="sm" onClick={() => connect.mutate(status.provider)} disabled={connect.isPending}>
                    {connect.isPending && connect.variables === status.provider && <Spinner />}
                    Connecter
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={disconnecting !== null} onOpenChange={(open) => !open && setDisconnecting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Déconnecter {disconnecting ? names[disconnecting] : ""}?</AlertDialogTitle>
            <AlertDialogDescription>
              Les quarts que Vexta a ajoutés à cet agenda en seront retirés. Le reste de votre agenda ne change pas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => disconnecting && disconnect.mutate(disconnecting)}
              disabled={disconnect.isPending}
            >
              {disconnect.isPending && <Spinner />}
              Déconnecter l&apos;agenda
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
