"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useEmployeesQuery } from "@/components/layout/employee-select";
import { useBillingSettingsQuery, useSaveSendCopies } from "@/hooks/use-billing-settings";
import { ApiError } from "@/lib/api";

/**
 * The employees put in copy by default when an invoice or a quote is sent, and on its
 * reminders — automatic or by hand. The send window starts with them ticked.
 */
export function SendCopiesCard({ kind }: { kind: "facture" | "soumission" }) {
  const { data: settings, isLoading } = useBillingSettingsQuery();
  const { data: people, isLoading: peopleLoading } = useEmployeesQuery();
  const save = useSaveSendCopies();
  const [picked, setPicked] = useState<string[] | null>(null);

  const stored = (kind === "facture" ? settings?.invoiceCcEmployeeIds : settings?.quoteCcEmployeeIds) ?? [];
  const value = picked ?? stored;
  const employees = people?.employees ?? [];

  async function submit() {
    try {
      await save.mutateAsync({
        invoiceCcEmployeeIds: kind === "facture" ? value : (settings?.invoiceCcEmployeeIds ?? []),
        quoteCcEmployeeIds: kind === "soumission" ? value : (settings?.quoteCcEmployeeIds ?? []),
      });
      setPicked(null);
      toast.success("Personnes en copie enregistrées.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer les personnes en copie.");
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Users className="size-4" />
          En copie par défaut
        </CardTitle>
        <CardDescription>
          Les employés qui reçoivent une copie de chaque {kind === "facture" ? "facture" : "soumission"} envoyée et de
          ses relances. Vous pouvez encore les décocher au moment de l&apos;envoi.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading || peopleLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : employees.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun employé encore.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {employees.map((employee) => (
              <li key={employee.id}>
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    checked={value.includes(employee.id)}
                    onCheckedChange={(checked) =>
                      setPicked(checked === true ? [...value, employee.id] : value.filter((id) => id !== employee.id))
                    }
                  />
                  <span className="min-w-0 truncate">
                    {employee.name}
                    {employee.jobTitle && <span className="text-muted-foreground"> · {employee.jobTitle}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <CardFooter>
        <Button onClick={() => void submit()} disabled={save.isPending || picked === null}>
          {save.isPending && <Spinner />}
          Enregistrer
        </Button>
      </CardFooter>
    </Card>
  );
}
