"use client";

import { useState } from "react";
import { ShoppingBasket } from "lucide-react";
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
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useOrdersPauseQuery, useSetOrdersPause } from "@/hooks/use-platform-settings";

const since = new Intl.DateTimeFormat("fr-CA", { dateStyle: "long", timeStyle: "short" });

/**
 * Stops every company taking orders at once, and starts them again. Each company's own switch is
 * left as it was, so resuming puts every basket back where it stood.
 */
export function OrdersPauseCard() {
  const { data, isLoading } = useOrdersPauseQuery();
  const setPause = useSetOrdersPause();
  const [confirming, setConfirming] = useState(false);

  async function apply(paused: boolean) {
    try {
      await setPause.mutateAsync(paused);
      toast.success(paused ? "Prise de commandes suspendue pour toutes les entreprises." : "Prise de commandes rétablie.");
      setConfirming(false);
    } catch {
      toast.error(paused ? "Impossible de suspendre les commandes." : "Impossible de rétablir les commandes.");
    }
  }

  const paused = data?.paused ?? false;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShoppingBasket className="size-4" />
            Commandes en ligne
          </CardTitle>
          {data && (
            <Badge variant={paused ? "destructive" : "default"}>{paused ? "Suspendues" : "Ouvertes"}</Badge>
          )}
        </div>
        <CardDescription>
          Suspend la prise de commandes pour toutes les entreprises : les paniers disparaissent des
          pages publiques et des catalogues, et aucune nouvelle commande n&apos;est acceptée. Le
          choix de chaque entreprise est conservé et revient tel quel à la reprise.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading || !data ? (
          <Skeleton className="h-5 w-2/3" />
        ) : paused ? (
          <p className="text-sm text-muted-foreground">
            Suspendues depuis le {data.since ? since.format(new Date(data.since)) : "—"}.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Les entreprises qui acceptent les commandes les reçoivent normalement.
          </p>
        )}
      </CardContent>
      <CardFooter>
        {paused ? (
          <Button onClick={() => apply(false)} disabled={setPause.isPending}>
            {setPause.isPending && <Spinner />}
            Rétablir les commandes
          </Button>
        ) : (
          <Button variant="destructive" onClick={() => setConfirming(true)} disabled={!data || setPause.isPending}>
            Suspendre les commandes
          </Button>
        )}
      </CardFooter>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Suspendre les commandes pour toutes les entreprises?</AlertDialogTitle>
            <AlertDialogDescription>
              Plus aucune entreprise ne pourra recevoir de commande en ligne jusqu&apos;à ce que vous
              les rétablissiez. Les paniers en cours des visiteurs ne pourront pas être envoyés.
              Les commandes déjà reçues ne changent pas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => apply(true)} disabled={setPause.isPending}>
              {setPause.isPending && <Spinner />}
              Suspendre les commandes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
