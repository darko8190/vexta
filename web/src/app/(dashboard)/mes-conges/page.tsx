"use client";

import { useState } from "react";
import { CalendarDays, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { LeaveSheet, LeavesSection } from "@/components/hr/employee/leaves-section";
import { useMyEmployeeQuery } from "@/hooks/use-my-employee";

/** The employee's own leave: what they asked for, what was answered, and a new request. */
export default function MyLeavesPage() {
  const { data: me, isLoading } = useMyEmployeeQuery();
  const [open, setOpen] = useState(false);
  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Mes demandes de congés"
        description="Vos vacances, congés et absences, et ce qui a été répondu."
        action={
          me ? (
            <Button onClick={() => setOpen(true)} className="self-start sm:self-auto">
              <Plus />
              Demander un congé
            </Button>
          ) : undefined
        }
      />
      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : !me ? (
        <NoEmployeeFile icon={CalendarDays} />
      ) : (
        <>
          <LeavesSection employeeId={me.id} canDecide={false} hideAdd />
          <LeaveSheet employeeId={me.id} open={open} onOpenChange={setOpen} />
        </>
      )}
    </div>
  );
}

function NoEmployeeFile({ icon }: { icon: typeof CalendarDays }) {
  return (
    <EmptyState
      icon={icon}
      title="Aucune fiche d'employé"
      description="Votre compte n'est lié à aucune fiche d'employé. Demandez à votre employeur de vous y associer."
    />
  );
}
