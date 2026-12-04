"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useCompanyProfileQuery } from "@/hooks/use-company";
import { ApiError, api } from "@/lib/api";

const GOES = [
  "Projets, tâches et tout ce qui y est inscrit (matériaux, heures, dépenses, frais, documents, notes)",
  "Soumissions",
  "Factures, paiements, remboursements, crédits et factures récurrentes",
  "Feuilles de temps, poinçons, horaire, banque d'heures et demandes de congés",
  "Commandes en ligne, bons de commande, réceptions et factures de fournisseurs",
  "Réponses aux formulaires et historique d'envois",
];

const STAYS = [
  "Tous les paramètres",
  "Employés et équipes",
  "Catalogue : produits, assemblages, équipements, fournisseurs",
  "Gabarits et formulaires, y compris ceux par défaut",
  "Clients, leurs contacts, adresses et équipements",
];

/**
 * « Supprimer les données » : to start over after a trial, or after an import gone wrong,
 * without setting the company up again. The owner only; confirmed by typing the company's name.
 */
export function ResetDataCard() {
  const queryClient = useQueryClient();
  const { data: company } = useCompanyProfileQuery();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const name = company?.name ?? "";
  const matches = name !== "" && typed.trim().toLocaleLowerCase("fr-CA") === name.trim().toLocaleLowerCase("fr-CA");

  const reset = useMutation({
    mutationFn: () => api.post("company/supprimer-donnees", { companyName: typed.trim() }),
    // Every list in the app showed something that is gone.
    onSuccess: () => queryClient.invalidateQueries(),
  });

  async function submit() {
    try {
      await reset.mutateAsync();
      toast.success("Les données ont été supprimées. La configuration est conservée.");
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de supprimer les données.");
    }
  }

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <TriangleAlert className="size-4 text-destructive" />
          Supprimer les données
        </CardTitle>
        <CardDescription>
          Pour repartir à zéro sans refaire la configuration. Ce qui est supprimé ne passe pas par la corbeille et ne
          peut pas être récupéré.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ResetLists />
        <Button
          variant="destructive"
          onClick={() => {
            setTyped("");
            setOpen(true);
          }}
        >
          Supprimer les données…
        </Button>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Supprimer toutes les données ?</DialogTitle>
            <DialogDescription>
              Les projets, soumissions, factures, heures et le reste de l&apos;activité seront supprimés pour de bon.
              La configuration, les employés, le catalogue, les gabarits et les clients restent.
            </DialogDescription>
          </DialogHeader>
          <div className="px-4">
            <Field>
              <FieldLabel htmlFor="reset-data-name">
                Pour confirmer, tapez le nom de l&apos;entreprise : <span className="font-semibold">{name}</span>
              </FieldLabel>
              <Input
                id="reset-data-name"
                value={typed}
                autoComplete="off"
                onChange={(event) => setTyped(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && matches && !reset.isPending) void submit();
                }}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="destructive" onClick={() => void submit()} disabled={!matches || reset.isPending}>
              {reset.isPending && <Spinner />}
              Supprimer les données
            </Button>
            <DialogClose render={<Button type="button" variant="outline" />}>Annuler</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function ResetLists() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <p className="mb-1.5 text-sm font-medium text-foreground">Supprimé</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {GOES.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-foreground">Conservé</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {STAYS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
