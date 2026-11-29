"use client";

import { useState } from "react";
import { Car, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { assetKindGroups, assetKinds } from "@/lib/asset-kinds";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { RequiredMark } from "@/components/ui/required-mark";
import { ApiError } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadErrorState } from "@/components/layout/load-error-state";
import { PageHeader } from "@/components/layout/page-header";
import { useCreateMyAsset, useMyAssetCompaniesQuery, useMyAssetsQuery, type MyAsset } from "@/hooks/use-personal-profile";
import { formatDateOnly, formatMoment } from "@/lib/dates";
import { projectStatusBadgeVariant, projectStatusLabels } from "@/lib/labels";

/**
 * What this person owns that the companies of Vexta work on — the car at the garage, the house
 * at the contractor — with the maintenance coming up and the work already done.
 *
 * Pattern: List / Index. A new one is filed on the person's client file at every company they
 * are a client of.
 */
export default function MyAssetsPage() {
  const { data, isLoading, isError, error, refetch } = useMyAssetsQuery();
  const assets = data ?? [];
  const [adding, setAdding] = useState(false);

  return (
    <div>
      <PageHeader
        title="Mes actifs"
        description="Ce que les entreprises de Vexta entretiennent pour vous : véhicules, bâtiments, équipements."
        action={
          <Button onClick={() => setAdding(true)}>
            <Plus />
            Ajouter un actif
          </Button>
        }
      />
      <AddAssetSheet open={adding} onOpenChange={setAdding} />

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : isError ? (
        <LoadErrorState error={error} onRetry={() => void refetch()} />
      ) : assets.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <EmptyState
              icon={Car}
              title="Aucun actif"
              description="Quand une entreprise inscrit à votre dossier un véhicule, un bâtiment ou un équipement, il apparaît ici."
            />
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {assets.map((asset) => (
            <AssetCard key={asset.id} asset={asset} />
          ))}
        </ul>
      )}
    </div>
  );
}

function AssetCard({ asset }: { asset: MyAsset }) {
  const facts = [
    { label: "Type", value: asset.typeName },
    { label: "Numéro de série", value: asset.serialNumber },
    { label: "Référence", value: asset.reference },
    { label: "Utilisation", value: asset.usage != null ? `${asset.usage} ${asset.usageUnit ?? ""}`.trim() : null },
    { label: "Adresse", value: asset.address },
  ].filter((fact) => fact.value);

  return (
    <li className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-foreground">{asset.label}</p>
          <p className="text-sm text-muted-foreground">
            {asset.designation !== asset.label ? `${asset.designation} · ` : ""}
            {asset.companyName}
          </p>
        </div>
        {!asset.isActive && <Badge variant="outline">Inactif</Badge>}
      </div>

      {facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label} className="flex gap-2">
              <dt className="text-muted-foreground">{fact.label} :</dt>
              <dd className="min-w-0 truncate text-foreground">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {asset.maintenances.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Entretiens prévus</p>
          <ul className="mt-1 space-y-1 text-sm">
            {asset.maintenances.map((maintenance) => (
              <li key={`${maintenance.label}-${maintenance.nextDue}`} className="flex justify-between gap-2">
                <span>{maintenance.label}</span>
                <span className="tabular-nums text-muted-foreground">{formatDateOnly(maintenance.nextDue)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {asset.projects.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Travaux</p>
          <ul className="mt-1 space-y-1 text-sm">
            {asset.projects.slice(0, 5).map((project) => (
              <li key={project.number} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  {project.number}
                  {project.description ? ` — ${project.description}` : ""}
                  <span className="text-muted-foreground"> · {formatMoment(project.createdAt)}</span>
                </span>
                <Badge variant={projectStatusBadgeVariant[project.status]}>{projectStatusLabels[project.status]}</Badge>
              </li>
            ))}
          </ul>
        </div>
      )}

      {asset.notes && <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{asset.notes}</p>}
    </li>
  );
}

function AddAssetSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data: companies, isLoading } = useMyAssetCompaniesQuery(open);
  const create = useCreateMyAsset();
  const [kindName, setKindName] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [serial, setSerial] = useState("");
  const [reference, setReference] = useState("");
  const [usage, setUsage] = useState("");
  const [details, setDetails] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");

  const list = companies ?? [];
  const kind = assetKinds.find((item) => item.name === kindName) ?? null;

  function close() {
    onOpenChange(false);
    setKindName(null);
    setLabel("");
    setMake("");
    setModel("");
    setYear("");
    setSerial("");
    setReference("");
    setUsage("");
    setDetails({});
    setNotes("");
  }

  async function submit() {
    if (!kind) {
      toast.error("Choisissez le type d'actif.");
      return;
    }
    if (!label.trim()) {
      toast.error("Donnez un nom à cet actif.");
      return;
    }
    try {
      await create.mutateAsync({
        typeName: kind.name,
        label: label.trim(),
        make: kind.make ? make.trim() || null : null,
        model: kind.model ? model.trim() || null : null,
        year: kind.year && year ? Number(year) : null,
        serialNumber: kind.serial ? serial.trim() || null : null,
        reference: kind.reference ? reference.trim() || null : null,
        usage: kind.usageUnit && usage ? Number(usage.replace(",", ".")) : null,
        usageUnit: kind.usageUnit && usage ? kind.usageUnit : null,
        details: (kind.details ?? [])
          .map((detail) => ({ label: detail.label, value: (details[detail.label] ?? "").trim() }))
          .filter((detail) => detail.value),
        notes: notes.trim() || null,
      });
      toast.success(
        list.length > 1 ? "Actif ajouté à votre dossier chez chacune de vos entreprises." : "Actif ajouté.",
      );
      close();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible d'ajouter cet actif.");
    }
  }

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Ajouter un actif</SheetTitle>
          <SheetDescription>
            Un véhicule, un bâtiment ou un équipement que vous possédez. Il s&apos;ajoute à votre dossier chez toutes
            les entreprises dont vous êtes client, qui pourront l&apos;entretenir.
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4">
          {isLoading ? (
            <Spinner />
          ) : list.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Vous n&apos;êtes encore client d&apos;aucune entreprise sur Vexta. Un actif s&apos;ajoute à votre dossier
              chez vos entreprises : passez une commande ou remplissez le formulaire client d&apos;une entreprise d&apos;abord.
            </p>
          ) : (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="asset-kind">
                  Type
                  <RequiredMark />
                </FieldLabel>
                <Select value={kindName} onValueChange={(value) => setKindName(value)}>
                  <SelectTrigger id="asset-kind" className="w-full">
                    <SelectValue>{(value: string | null) => value ?? "Choisir le type"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {assetKindGroups.map((group) => (
                      <SelectGroup key={group}>
                        <SelectLabel>{group}</SelectLabel>
                        {assetKinds
                          .filter((item) => item.group === group)
                          .map((item) => (
                            <SelectItem key={item.name} value={item.name}>
                              {item.name}
                            </SelectItem>
                          ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              {kind && (
                <>
                  <Field>
                    <FieldLabel htmlFor="asset-label">
                      Nom
                      <RequiredMark />
                    </FieldLabel>
                    <Input
                      id="asset-label"
                      value={label}
                      onChange={(event) => setLabel(event.target.value)}
                      placeholder={kind.example}
                    />
                    <FieldDescription>Le nom que vous lui donnez, pour le reconnaître.</FieldDescription>
                  </Field>
                  {(kind.make || kind.model) && (
                    <div className="grid grid-cols-2 gap-3">
                      {kind.make && (
                        <Field>
                          <FieldLabel htmlFor="asset-make">Marque</FieldLabel>
                          <Input id="asset-make" value={make} onChange={(event) => setMake(event.target.value)} />
                        </Field>
                      )}
                      {kind.model && (
                        <Field>
                          <FieldLabel htmlFor="asset-model">Modèle</FieldLabel>
                          <Input id="asset-model" value={model} onChange={(event) => setModel(event.target.value)} />
                        </Field>
                      )}
                    </div>
                  )}
                  {(kind.year || kind.usageUnit) && (
                    <div className="grid grid-cols-2 gap-3">
                      {kind.year && (
                        <Field>
                          <FieldLabel htmlFor="asset-year">{kind.year}</FieldLabel>
                          <Input
                            id="asset-year"
                            type="number"
                            inputMode="numeric"
                            value={year}
                            onChange={(event) => setYear(event.target.value)}
                          />
                        </Field>
                      )}
                      {kind.usageUnit && (
                        <Field>
                          <FieldLabel htmlFor="asset-usage">
                            {kind.usageUnit === "km" ? "Kilométrage" : "Heures d'utilisation"}
                          </FieldLabel>
                          <Input
                            id="asset-usage"
                            inputMode="decimal"
                            value={usage}
                            onChange={(event) => setUsage(event.target.value)}
                            placeholder={kind.usageUnit}
                          />
                        </Field>
                      )}
                    </div>
                  )}
                  {kind.serial && (
                    <Field>
                      <FieldLabel htmlFor="asset-serial">{kind.serial}</FieldLabel>
                      <Input id="asset-serial" value={serial} onChange={(event) => setSerial(event.target.value)} />
                    </Field>
                  )}
                  {kind.reference && (
                    <Field>
                      <FieldLabel htmlFor="asset-reference">{kind.reference}</FieldLabel>
                      <Input id="asset-reference" value={reference} onChange={(event) => setReference(event.target.value)} />
                    </Field>
                  )}
                  {(kind.details ?? []).map((detail, index) => (
                    <Field key={detail.label}>
                      <FieldLabel htmlFor={`asset-detail-${index}`}>{detail.label}</FieldLabel>
                      <Input
                        id={`asset-detail-${index}`}
                        value={details[detail.label] ?? ""}
                        placeholder={detail.placeholder}
                        onChange={(event) => setDetails((current) => ({ ...current, [detail.label]: event.target.value }))}
                      />
                    </Field>
                  ))}
                  <Field>
                    <FieldLabel htmlFor="asset-notes">Notes</FieldLabel>
                    <Textarea id="asset-notes" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
                  </Field>
                </>
              )}
            </FieldGroup>
          )}
        </div>
        <SheetFooter>
          <Button onClick={() => void submit()} disabled={create.isPending || list.length === 0}>
            {create.isPending && <Spinner />}
            Ajouter l&apos;actif
          </Button>
          <Button variant="outline" onClick={close}>
            Annuler
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
