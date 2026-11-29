"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Clock, Copy, ExternalLink, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { RequiredMark } from "@/components/ui/required-mark";
import { ConfirmDeleteDialog } from "@/components/layout/confirm-delete-dialog";
import {
  useDeleteTimeClockDevice,
  useNewTimeClockKey,
  useSaveTimeClockDevice,
  useTimeClockDevicesQuery,
  type TimeClockDevice,
} from "@/hooks/use-time-clock";
import { ApiError } from "@/lib/api";
import { formatMoment } from "@/lib/dates";

function linkFor(key: string) {
  return `${window.location.origin}/horodateur?cle=${encodeURIComponent(key)}`;
}

/**
 * The company's time clocks: a tablet at the shop, a computer in the site trailer. Each one is
 * opened once with its link; employees then type their code on it.
 */
export function TimeClocksCard() {
  const { data, isLoading } = useTimeClockDevicesQuery();
  const remove = useDeleteTimeClockDevice();
  const newKey = useNewTimeClockKey();
  const [editing, setEditing] = useState<TimeClockDevice | "new" | null>(null);
  const [deleting, setDeleting] = useState<TimeClockDevice | null>(null);
  const [shown, setShown] = useState<{ name: string; key: string } | null>(null);

  async function regenerate(device: TimeClockDevice) {
    try {
      const result = await newKey.mutateAsync(device.id);
      setShown({ name: result.device.name, key: result.key });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de créer un nouveau lien.");
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast.success("Horodateur supprimé. Son lien ne fonctionne plus.");
      setDeleting(null);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de supprimer cet horodateur.");
    }
  }

  const devices = data ?? [];

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Clock className="size-4" />
          Horodateurs
        </CardTitle>
        <CardDescription>
          Un appareil installé à un endroit où vos employés entrent leur code pour ouvrir leur espace, sans mot de passe.
          Le code de chaque employé se choisit dans sa fiche.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : devices.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun horodateur encore.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {devices.map((device) => (
              <li key={device.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium text-foreground">
                    {device.name}
                    {!device.isActive && <Badge variant="outline">Désactivé</Badge>}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {device.location ? `${device.location} · ` : ""}
                    Déconnexion après {device.inactivityMinutes} min sans activité
                    {device.lastUsedAt ? ` · utilisé ${formatMoment(device.lastUsedAt)}` : ""}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => void regenerate(device)} disabled={newKey.isPending}>
                    <KeyRound />
                    Nouveau lien
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Modifier ${device.name}`} onClick={() => setEditing(device)}>
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Supprimer ${device.name}`} onClick={() => setDeleting(device)}>
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Button variant="outline" onClick={() => setEditing("new")}>
          <Plus />
          Ajouter un horodateur
        </Button>
      </CardContent>

      <DeviceDialog
        device={editing === "new" ? undefined : (editing ?? undefined)}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        onCreated={(name, key) => setShown({ name, key })}
      />

      <Dialog open={shown !== null} onOpenChange={(open) => !open && setShown(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Lien de l&apos;horodateur « {shown?.name} »</DialogTitle>
            <DialogDescription>
              Ouvrez ce lien une fois sur l&apos;appareil qui servira d&apos;horodateur. Il ne sera plus affiché : gardez-le
              ou créez un nouveau lien plus tard.
            </DialogDescription>
          </DialogHeader>
          {shown && (
            <Input readOnly value={linkFor(shown.key)} onFocus={(event) => event.currentTarget.select()} aria-label="Lien" />
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                if (!shown) return;
                void navigator.clipboard.writeText(linkFor(shown.key)).then(() => toast.success("Lien copié."));
              }}
            >
              <Copy />
              Copier le lien
            </Button>
            <Button
              onClick={() => {
                if (!shown) return;
                // This device becomes the time clock: the session open on it is closed.
                window.location.href = linkFor(shown.key);
              }}
            >
              <ExternalLink />
              Utiliser cet appareil
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Supprimer cet horodateur ?"
        description={`« ${deleting?.name ?? ""} » ne pourra plus ouvrir de session. Les heures déjà entrées restent.`}
        onConfirm={() => void confirmDelete()}
        pending={remove.isPending}
      />
    </Card>
  );
}

function DeviceDialog({
  device,
  open,
  onOpenChange,
  onCreated,
}: {
  device?: TimeClockDevice;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (name: string, key: string) => void;
}) {
  const save = useSaveTimeClockDevice();
  const [name, setName] = useState<string | null>(null);
  const [location, setLocation] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<string | null>(null);
  const [active, setActive] = useState<boolean | null>(null);

  const values = {
    name: name ?? device?.name ?? "",
    location: location ?? device?.location ?? "",
    minutes: minutes ?? String(device?.inactivityMinutes ?? 2),
    active: active ?? device?.isActive ?? true,
  };

  function close() {
    setName(null);
    setLocation(null);
    setMinutes(null);
    setActive(null);
    onOpenChange(false);
  }

  async function submit() {
    try {
      const result = await save.mutateAsync({
        id: device?.id,
        values: {
          name: values.name.trim(),
          location: values.location.trim() || null,
          inactivityMinutes: Number(values.minutes),
          isActive: values.active,
        },
      });
      toast.success(device ? "Horodateur enregistré." : "Horodateur ajouté.");
      close();
      if (result.key) onCreated(result.device.name, result.key);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'enregistrer cet horodateur.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{device ? "Modifier l'horodateur" : "Nouvel horodateur"}</DialogTitle>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="clock-name">
              Nom
              <RequiredMark />
            </FieldLabel>
            <Input id="clock-name" value={values.name} onChange={(event) => setName(event.target.value)} placeholder="Tablette de l'atelier" />
          </Field>
          <Field>
            <FieldLabel htmlFor="clock-location">Endroit</FieldLabel>
            <Input id="clock-location" value={values.location} onChange={(event) => setLocation(event.target.value)} placeholder="Atelier, entrée des employés" />
          </Field>
          <Field>
            <FieldLabel htmlFor="clock-minutes">
              Déconnexion automatique (minutes)
              <RequiredMark />
            </FieldLabel>
            <Input
              id="clock-minutes"
              type="number"
              inputMode="numeric"
              min="1"
              max="240"
              className="max-w-32"
              value={values.minutes}
              onChange={(event) => setMinutes(event.target.value)}
            />
            <FieldDescription>Sans aucune action pendant ce temps, l&apos;employé est déconnecté et l&apos;écran du code revient.</FieldDescription>
          </Field>
          {device && (
            <label className="flex items-center gap-2 text-sm text-foreground">
              <Checkbox checked={values.active} onCheckedChange={(checked) => setActive(checked === true)} />
              Actif
            </label>
          )}
        </FieldGroup>
        <DialogFooter>
          <Button onClick={() => void submit()} disabled={save.isPending || !values.name.trim()}>
            {save.isPending && <Spinner />}
            {device ? "Enregistrer" : "Ajouter l'horodateur"}
          </Button>
          <Button variant="outline" onClick={close}>
            Annuler
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
