"use client";

import { useState } from "react";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useEmployeesQuery } from "@/components/layout/employee-select";
import { useJobApplicationRecipientsQuery, useSaveJobApplicationRecipients } from "@/hooks/use-job-postings";
import { ApiError } from "@/lib/api";
import { ex } from "@/lib/placeholders";

export function splitEmails(text: string): string[] {
  return text
    .split(/[,;\s]+/)
    .map((email) => email.trim())
    .filter(Boolean);
}

/** Addresses typed in, and employees ticked: who receives an application. */
export function RecipientsFields({
  idPrefix,
  emailsText,
  onEmailsText,
  employeeIds,
  onEmployeeIds,
}: {
  idPrefix: string;
  emailsText: string;
  onEmailsText: (value: string) => void;
  employeeIds: string[];
  onEmployeeIds: (value: string[]) => void;
}) {
  const { data: people, isLoading } = useEmployeesQuery();
  const employees = people?.employees ?? [];

  return (
    <div className="space-y-4">
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-emails`}>Courriels</FieldLabel>
        <Input
          id={`${idPrefix}-emails`}
          value={emailsText}
          onChange={(event) => onEmailsText(event.target.value)}
          placeholder={ex("emplois@entreprise.ca, rh@entreprise.ca")}
        />
        <FieldDescription>Un ou plusieurs, séparés par des virgules.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel>Employés</FieldLabel>
        {isLoading ? (
          <Skeleton className="h-12 w-full" />
        ) : employees.length === 0 ? (
          <FieldDescription>Aucun employé encore.</FieldDescription>
        ) : (
          <ul className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
            {employees.map((employee) => (
              <li key={employee.id}>
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    checked={employeeIds.includes(employee.id)}
                    onCheckedChange={(checked) =>
                      onEmployeeIds(
                        checked === true ? [...employeeIds, employee.id] : employeeIds.filter((id) => id !== employee.id),
                      )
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
      </Field>
    </div>
  );
}

/** Paramètres › Emplois, and the guide: who is told of each application by default. */
export function JobApplicationRecipientsCard() {
  const { data, isLoading } = useJobApplicationRecipientsQuery();
  const save = useSaveJobApplicationRecipients();
  const [emailsText, setEmailsText] = useState<string | null>(null);
  const [employeeIds, setEmployeeIds] = useState<string[] | null>(null);

  const emails = emailsText ?? (data?.emails ?? []).join(", ");
  const people = employeeIds ?? data?.employeeIds ?? [];
  const dirty = emailsText !== null || employeeIds !== null;

  async function submit() {
    try {
      await save.mutateAsync({ emails: splitEmails(emails), employeeIds: people });
      setEmailsText(null);
      setEmployeeIds(null);
      toast.success("Destinataires des candidatures enregistrés.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer les destinataires.");
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Mail className="size-4" />
          Candidatures reçues
        </CardTitle>
        <CardDescription>
          Qui reçoit un courriel à chaque candidature, par défaut. Chaque offre peut nommer ses propres personnes.
          {data && data.emails.length === 0 && data.employeeIds.length === 0 && (
            <>
              {" "}
              Personne pour l&apos;instant : le courriel de l&apos;entreprise
              {data.companyEmail ? ` (${data.companyEmail})` : ""} les reçoit.
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <RecipientsFields
            idPrefix="recipients"
            emailsText={emails}
            onEmailsText={setEmailsText}
            employeeIds={people}
            onEmployeeIds={setEmployeeIds}
          />
        )}
      </CardContent>
      <CardFooter>
        <Button onClick={() => void submit()} disabled={save.isPending || !dirty}>
          {save.isPending && <Spinner />}
          Enregistrer
        </Button>
      </CardFooter>
    </Card>
  );
}
