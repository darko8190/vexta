"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { TermsCheckbox } from "@/components/terms/terms-checkbox";
import { TermsText } from "@/components/terms/terms-text";
import { api, ApiError } from "@/lib/api";
import { TERMS_VERSION } from "@/lib/terms";

interface TermsStatus {
  currentVersion: string;
  acceptedVersion: string | null;
  acceptedAt: string | null;
  acceptedBy: string | null;
  mustAccept: boolean;
  canAccept: boolean;
}

/**
 * Holds a company to the terms in force. Its administrator sees them before anything else and
 * accepts them once per version; everyone else is told the company has not accepted them yet.
 * Personal spaces and clients are not asked: the terms bind a company.
 */
export function TermsGate() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["conditions"],
    queryFn: () => api.get<TermsStatus>("conditions"),
    staleTime: 5 * 60_000,
  });
  const [checked, setChecked] = useState(false);

  const accept = useMutation({
    mutationFn: () => api.post<TermsStatus>("conditions/accepter", { version: TERMS_VERSION }),
    onSuccess: (next) => queryClient.setQueryData(["conditions"], next),
  });

  if (!data?.mustAccept) return null;

  if (!data.canAccept) {
    return (
      <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-800 dark:text-amber-300">
        Les conditions d&apos;utilisation de Vexta ont changé : un administrateur de l&apos;entreprise doit les accepter.
      </div>
    );
  }

  async function submit() {
    try {
      await accept.mutateAsync();
      toast.success("Conditions d'utilisation acceptées.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer l'acceptation.");
    }
  }

  return (
    <Dialog open>
      <DialogContent showCloseButton={false} className="max-h-[90dvh] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="size-4" />
            Conditions d&apos;utilisation
          </DialogTitle>
          <DialogDescription>
            {data.acceptedVersion
              ? "Les conditions ont été mises à jour. Lisez-les et acceptez-les pour continuer."
              : "Lisez et acceptez les conditions d'utilisation de Vexta pour continuer."}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[55dvh] overflow-y-auto rounded-lg border border-border p-4">
          <TermsText />
        </div>
        <div className="px-4">
          <TermsCheckbox id="terms-gate" checked={checked} onCheckedChange={setChecked} />
        </div>
        <DialogFooter>
          <Button onClick={() => void submit()} disabled={!checked || accept.isPending}>
            {accept.isPending && <Spinner />}
            Accepter et continuer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
