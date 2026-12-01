"use client";

import { useState } from "react";
import { CalendarDays, Lock, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RequiredMark } from "@/components/ui/required-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import { roleViewOptions } from "@/components/layout/nav-config";
import { RecipientsFields, splitEmails } from "@/components/hr/application-recipients";
import {
  useDeleteTenantRole,
  useLeaveSettingsQuery,
  useSaveLeaveSettings,
  useSaveTenantRole,
  useTenantRolesQuery,
  type TenantRole,
} from "@/hooks/use-tenant-roles";
import { ApiError } from "@/lib/api";
import { userRoleHints, userRoleLabels } from "@/lib/labels";
import { ex } from "@/lib/placeholders";
import { cn } from "@/lib/utils";

type RightColumn = "voir" | "creer" | "modifier" | "supprimer";

const RIGHT_COLUMNS: { key: RightColumn; label: string }[] = [
  { key: "voir", label: "Voir" },
  { key: "creer", label: "Créer" },
  { key: "modifier", label: "Modifier" },
  { key: "supprimer", label: "Supprimer" },
];

/** Views with nothing to create or change in them. */
const READ_ONLY_VIEWS = ["/tableau-de-bord"];

/** « Clients : créer, modifier » — what a role may do, view by view, for its row. */
function rightsSummary(role: TenantRole) {
  const parts = roleViewOptions()
    .map((item) => {
      const actions = RIGHT_COLUMNS.filter(
        (column) => column.key !== "voir" && role.rights.includes(`${item.href}:${column.key}`),
      ).map((column) => column.label.toLowerCase());
      return actions.length ? `${item.label} : ${actions.join(", ")}` : null;
    })
    .filter(Boolean);
  return parts.length ? parts.join(" · ") : "Consultation seulement";
}

/** What the employee's built-in role shows, besides their own tabs. Kept beside the options for the read-only rows. */
const EMPLOYEE_DEFAULT_VIEWS = ["/equipements"];

function viewLabels(views: string[] | "toutes") {
  if (views === "toutes") return "Toutes les vues";
  const labels = roleViewOptions().filter((item) => views.includes(item.href)).map((item) => item.label);
  return labels.length ? labels.join(", ") : "Seulement ses propres onglets";
}

/** The three roles every company has, shown as they are: not editable. */
function DefaultRoles() {
  const rows: { name: string; hint: string; views: string[] | "toutes" }[] = [
    { name: userRoleLabels.TenantAdmin, hint: userRoleHints.TenantAdmin, views: "toutes" },
    { name: userRoleLabels.ProjectManager, hint: userRoleHints.ProjectManager, views: "toutes" },
    { name: userRoleLabels.TenantUser, hint: userRoleHints.TenantUser, views: EMPLOYEE_DEFAULT_VIEWS },
  ];
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {rows.map((row) => (
        <li key={row.name} className="flex items-start gap-3 p-3">
          <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-foreground">{row.name}</span>
              <Badge variant="outline">Par défaut</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{row.hint}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Vues : {viewLabels(row.views)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function RoleDialog({
  open,
  role,
  onOpenChange,
}: {
  open: boolean;
  role?: TenantRole;
  onOpenChange: (open: boolean) => void;
}) {
  const save = useSaveTenantRole();
  const [name, setName] = useState(role?.name ?? "");
  const [views, setViews] = useState<string[]>(role?.views ?? EMPLOYEE_DEFAULT_VIEWS);
  const [rights, setRights] = useState<string[]>(role?.rights ?? []);
  const options = roleViewOptions();

  /** Ticking a right shows the view; hiding the view takes its rights away. */
  function toggle(href: string, key: RightColumn, on: boolean) {
    if (key === "voir") {
      setViews(on ? [...new Set([...views, href])] : views.filter((view) => view !== href));
      if (!on) setRights(rights.filter((right) => !right.startsWith(`${href}:`)));
      return;
    }
    const right = `${href}:${key}`;
    setRights(on ? [...new Set([...rights, right])] : rights.filter((candidate) => candidate !== right));
    if (on && !views.includes(href)) setViews([...views, href]);
  }

  function applicable(key: RightColumn) {
    return options.filter((item) => key === "voir" || !READ_ONLY_VIEWS.includes(item.href));
  }

  function columnState(key: RightColumn): "tout" | "partiel" | "rien" {
    const items = applicable(key);
    const on = items.filter((item) =>
      key === "voir" ? views.includes(item.href) : rights.includes(`${item.href}:${key}`),
    ).length;
    return on === 0 ? "rien" : on === items.length ? "tout" : "partiel";
  }

  function toggleColumn(key: RightColumn, on: boolean) {
    const hrefs = applicable(key).map((item) => item.href);
    if (key === "voir") {
      setViews(on ? [...new Set([...views, ...hrefs])] : views.filter((view) => !hrefs.includes(view)));
      if (!on) setRights([]);
      return;
    }
    const column = hrefs.map((href) => `${href}:${key}`);
    setRights(on ? [...new Set([...rights, ...column])] : rights.filter((right) => !column.includes(right)));
    if (on) setViews([...new Set([...views, ...hrefs])]);
  }

  async function submit() {
    if (!name.trim()) {
      toast.error("Donnez un nom au rôle.");
      return;
    }
    try {
      await save.mutateAsync({ id: role?.id, values: { name: name.trim(), canManage: rights.length > 0, views, rights } });
      toast.success(role ? "Rôle enregistré." : "Rôle ajouté.");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer ce rôle.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{role ? "Modifier le rôle" : "Nouveau rôle"}</DialogTitle>
          <DialogDescription>
            Ce que ses employés voient dans le menu, et ce qu&apos;ils ont le droit de faire. Leurs
            propres onglets (bons de travail, feuilles de temps, congés, horaire, dépenses) restent toujours.
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-4 flex-1 space-y-5 overflow-y-auto px-4">
          <Field>
            <FieldLabel htmlFor="role-name">
              Nom
              <RequiredMark />
            </FieldLabel>
            <Input id="role-name" value={name} onChange={(event) => setName(event.target.value)} placeholder={ex("Contremaître")} maxLength={80} />
          </Field>

          <Field>
            <FieldLabel>Vues et droits</FieldLabel>
            <FieldDescription>
              Cochez ce que le rôle voit dans le menu, puis ce qu&apos;il peut y faire. Sans droit, la vue
              se consulte seulement.
            </FieldDescription>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-2.5 py-2 text-left font-medium">Vue</th>
                    {RIGHT_COLUMNS.map((column) => (
                      <th key={column.key} className="w-20 px-1 py-2 text-center font-medium">
                        <label className="flex flex-col items-center gap-1">
                          {column.label}
                          <Checkbox
                            aria-label={`${column.label} : toutes les vues`}
                            checked={columnState(column.key) === "tout"}
                            onCheckedChange={(value) => toggleColumn(column.key, value === true)}
                          />
                        </label>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {options.map((item) => {
                    const Icon = item.icon;
                    const shown = views.includes(item.href);
                    return (
                      <tr key={item.href} className={cn(shown && "bg-primary/5")}>
                        <td className="px-2.5 py-1.5">
                          <span className="flex items-center gap-2 text-foreground">
                            <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                            {item.label}
                          </span>
                        </td>
                        {RIGHT_COLUMNS.map((column) => {
                          if (column.key !== "voir" && READ_ONLY_VIEWS.includes(item.href)) {
                            return <td key={column.key} className="text-center text-muted-foreground">—</td>;
                          }
                          const checked =
                            column.key === "voir" ? shown : rights.includes(`${item.href}:${column.key}`);
                          return (
                            <td key={column.key} className="py-1.5 text-center">
                              <Checkbox
                                aria-label={`${item.label} : ${column.label}`}
                                checked={checked}
                                onCheckedChange={(value) => toggle(item.href, column.key, value === true)}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <FieldDescription>
              Ses propres bons de travail, heures, notes et dépenses restent permis dans tous les cas. Les
              employés, les paramètres et le forfait restent à l&apos;administrateur.
            </FieldDescription>
          </Field>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Annuler</DialogClose>
          <Button onClick={() => void submit()} disabled={save.isPending}>
            {save.isPending && <Spinner />}
            {role ? "Enregistrer" : "Ajouter le rôle"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Paramètres › Employés et rôles › Rôles: the three built in, read only, and the company's own. */
export function RolesCard() {
  const { data, isLoading } = useTenantRolesQuery();
  const remove = useDeleteTenantRole();
  const [dialog, setDialog] = useState<{ role?: TenantRole } | null>(null);
  const [deleting, setDeleting] = useState<TenantRole | null>(null);

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast.success("Rôle supprimé.");
      setDeleting(null);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de supprimer ce rôle.");
    }
  }

  return (
    <Card className="max-w-3xl">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4" />
            Rôles
          </CardTitle>
          <CardDescription>
            Les rôles par défaut ne se modifient pas. Ajoutez les vôtres pour choisir ce que chacun voit et peut faire,
            puis donnez-les à vos employés dans leur fiche.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => setDialog({})}>
          <Plus />
          Nouveau rôle
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <DefaultRoles />

        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun rôle personnalisé pour l&apos;instant.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {(data ?? []).map((role) => (
              <li key={role.id} className="flex items-start gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{role.name}</span>
                    <Badge variant="secondary">{role.rights.length ? "Droits par vue" : "Consulte"}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {role.employeeCount} employé{role.employeeCount > 1 ? "s" : ""}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">Vues : {viewLabels(role.views)}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Droits : {rightsSummary(role)}</p>
                </div>
                <Button size="icon-sm" variant="ghost" aria-label={`Modifier ${role.name}`} onClick={() => setDialog({ role })}>
                  <Pencil />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label={`Supprimer ${role.name}`} onClick={() => setDeleting(role)}>
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      {dialog && (
        <RoleDialog key={dialog.role?.id ?? "nouveau"} open role={dialog.role} onOpenChange={(open) => !open && setDialog(null)} />
      )}
      <ConfirmDeleteDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Supprimer ce rôle ?"
        description={`Ses employés gardent leur rôle de base (${deleting?.canManage ? "chargé de projet" : "employé"}).`}
        onConfirm={() => void confirmDelete()}
        pending={remove.isPending}
      />
    </Card>
  );
}

/** Paramètres › Employés et rôles › Congés: whether the crew may ask, and who is told. */
export function LeaveSettingsCard() {
  const { data, isLoading } = useLeaveSettingsQuery();
  const save = useSaveLeaveSettings();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [emailsText, setEmailsText] = useState<string | null>(null);
  const [employeeIds, setEmployeeIds] = useState<string[] | null>(null);

  const on = enabled ?? data?.enabled ?? true;
  const emails = emailsText ?? (data?.emails ?? []).join(", ");
  const people = employeeIds ?? data?.employeeIds ?? [];
  const dirty = enabled !== null || emailsText !== null || employeeIds !== null;

  async function submit() {
    try {
      await save.mutateAsync({ enabled: on, emails: splitEmails(emails), employeeIds: people });
      setEnabled(null);
      setEmailsText(null);
      setEmployeeIds(null);
      toast.success("Réglages des congés enregistrés.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer ces réglages.");
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarDays className="size-4" />
          Demandes de congés
        </CardTitle>
        <CardDescription>
          Si vos employés peuvent demander leurs congés dans Vexta, et qui reçoit un courriel à chaque demande.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={on} onCheckedChange={(value) => setEnabled(value === true)} className="mt-0.5" />
              <span>
                <span className="font-medium text-foreground">Autoriser les demandes de congés</span>
                <span className="block text-muted-foreground">
                  Sinon, « Mes demandes de congés » disparaît du menu des employés.
                </span>
              </span>
            </label>
            {on && (
              <div>
                <p className="mb-2 text-sm font-medium text-foreground">Qui reçoit les demandes</p>
                <RecipientsFields
                  idPrefix="leave-recipients"
                  emailsText={emails}
                  onEmailsText={setEmailsText}
                  employeeIds={people}
                  onEmployeeIds={setEmployeeIds}
                />
                <p className="mt-2 text-xs text-muted-foreground">Personne de choisi : le courriel de l&apos;entreprise les reçoit.</p>
              </div>
            )}
          </>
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
