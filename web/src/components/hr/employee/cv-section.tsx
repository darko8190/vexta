"use client";

import { MailPlus, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { CvSection as CvForm } from "@/components/personal/cv-section";
import { useEmployeeCvQuery, useRequestEmployeeCv } from "@/hooks/use-employee-file";
import { ApiError } from "@/lib/api";
import { formatMoment } from "@/lib/dates";

/**
 * One CV per person, with the same fields as the CV a person writes in their own space.
 *
 * When the employee keeps their own, it is the one shown here, read from their space as they
 * save it: nothing to copy, nothing that falls behind. Otherwise the company fills the same form
 * on the file, and can ask the person to write theirs instead.
 */
export function CvSection({ employeeId }: { employeeId: string }) {
  const { data } = useEmployeeCvQuery(employeeId);
  const request = useRequestEmployeeCv(employeeId);
  const kept = data?.keptByEmployee ?? false;

  async function onRequest() {
    try {
      await request.mutateAsync();
      toast.success("Demande envoyée par courriel.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'envoyer la demande.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">CV</h2>
          <p className="text-sm text-muted-foreground">
            Un seul CV par personne, avec les mêmes champs que celui qu&apos;elle remplit dans son espace.
          </p>
        </div>
        {data && !kept && (
          <Button variant="outline" onClick={() => void onRequest()} disabled={request.isPending}>
            {request.isPending ? <Spinner /> : <MailPlus />}
            {data.requestedAt ? "Redemander à l'employé" : "Demander à l'employé de remplir son CV"}
          </Button>
        )}
      </div>

      {kept ? (
        <Alert>
          <UserCheck />
          <AlertTitle>Tenu à jour par l&apos;employé</AlertTitle>
          <AlertDescription>
            Ce CV vient de son espace
            {data?.profile.updatedAt ? `, modifié ${formatMoment(data.profile.updatedAt)}` : ""}. Chaque fois qu&apos;il le
            met à jour, cette fiche suit d&apos;elle-même.
          </AlertDescription>
        </Alert>
      ) : (
        data?.requestedAt && (
          <p className="text-sm text-muted-foreground">
            Demande envoyée {formatMoment(data.requestedAt)}. Dès que l&apos;employé remplit son CV, c&apos;est le sien qui
            paraît ici.
          </p>
        )
      )}

      <CvForm key={`${employeeId}-${kept}`} employeeId={employeeId} readOnly={kept} />
    </div>
  );
}
