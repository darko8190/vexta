"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Spinner } from "@/components/ui/spinner";
import { useClockPinQuery, useSetClockPin } from "@/hooks/use-time-clock";
import { ApiError } from "@/lib/api";

/** The code this employee types on a time clock. Never shown back: only whether there is one. */
export function ClockPinCard({ employeeId, hasAccess }: { employeeId: string; hasAccess: boolean }) {
  const { data } = useClockPinQuery(employeeId);
  const save = useSetClockPin(employeeId);
  const [pin, setPin] = useState("");

  async function submit(value: string | null) {
    try {
      await save.mutateAsync(value);
      setPin("");
      toast.success(value ? "Code de l'horodateur enregistré." : "Code de l'horodateur retiré.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer ce code.");
    }
  }

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Clock className="size-4" />
          Code de l&apos;horodateur
          {data?.hasCode ? <Badge variant="secondary">Code défini</Badge> : <Badge variant="outline">Aucun code</Badge>}
        </CardTitle>
        <CardDescription>
          Le code que l&apos;employé entre sur un horodateur pour ouvrir son espace.
          {!hasAccess && " Il doit d'abord avoir accès à l'application (« Inviter à l'application »)."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-end gap-2">
          <Field className="max-w-48">
            <FieldLabel htmlFor="clock-pin">
              {data?.hasCode ? "Nouveau code" : "Code"}
              <RequiredMark />
            </FieldLabel>
            <Input
              id="clock-pin"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
              placeholder="4 à 8 chiffres"
            />
          </Field>
          <Button onClick={() => void submit(pin)} disabled={save.isPending || pin.length < 4}>
            {save.isPending && <Spinner />}
            Enregistrer
          </Button>
          {data?.hasCode && (
            <Button variant="ghost" onClick={() => void submit(null)} disabled={save.isPending}>
              Retirer le code
            </Button>
          )}
        </div>
        <FieldDescription className="mt-2">Chaque employé a son propre code ; deux employés ne peuvent pas avoir le même.</FieldDescription>
      </CardContent>
    </Card>
  );
}
