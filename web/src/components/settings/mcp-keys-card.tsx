"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, KeyRound, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useCreateMcpKey, useMcpAvailabilityQuery,
  useMcpEndpointQuery, useMcpKeysQuery, useRevokeMcpKey, type McpKey } from "@/hooks/use-mcp-keys";
import { ApiError } from "@/lib/api";
import { ex } from "@/lib/placeholders";

function CopyField({ label, value, id }: { label: string; value: string; id: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex min-w-0 gap-2">
        <Input id={id} readOnly value={value} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Copier ${label.toLowerCase()}`}
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
    </Field>
  );
}

/**
 * The keys an outside system uses to work in Vexta through MCP — an AI agent, an automation.
 * A key acts as the person who made it, with their role, and only reads unless told otherwise.
 */
export function McpKeysCard() {
  const { data: keys, isLoading } = useMcpKeysQuery();
  const { data: endpoint } = useMcpEndpointQuery();
  const { data: availability } = useMcpAvailabilityQuery();
  const create = useCreateMcpKey();
  const revoke = useRevokeMcpKey();

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [canWrite, setCanWrite] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [target, setTarget] = useState<McpKey | undefined>(undefined);

  async function onCreate() {
    try {
      const created = await create.mutateAsync({ name: name.trim(), canWrite });
      setSecret(created.secret);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de créer la clé.");
    }
  }

  function closeCreate(open: boolean) {
    setCreateOpen(open);
    if (!open) {
      setName("");
      setCanWrite(false);
      setSecret(null);
    }
  }

  async function onRevoke() {
    if (!target) return;
    try {
      await revoke.mutateAsync(target.id);
      toast.success("Clé révoquée.");
      setTarget(undefined);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Impossible de révoquer la clé.");
    }
  }


  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="size-4" />
          Assistants IA et clés MCP
        </CardTitle>
        <CardDescription>
          Pour que Claude, ChatGPT ou un autre système travaille dans Vexta. L&apos;accès agit au nom de la personne
          qui l&apos;a donné, avec ses droits, et ne fait que lire sauf si l&apos;écriture est permise. La
          suppression n&apos;est jamais permise.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {availability && !availability.included && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-foreground">
            Les clés MCP ne font pas partie de votre forfait. Les clés existantes ne fonctionnent pas tant que la
            fonctionnalité n&apos;est pas ajoutée.
          </p>
        )}
        {endpoint && <CopyField id="mcp-endpoint" label="Adresse du serveur MCP" value={endpoint} />}
        {endpoint && (
          <div className="rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-sm">
            <p className="font-medium text-foreground">Connecter un assistant avec votre compte (sans clé)</p>
            <p className="mt-1 text-muted-foreground">
              Dans Claude, ChatGPT ou tout assistant compatible MCP, ajoutez un connecteur personnalisé, collez
              l&apos;adresse ci-dessus et connectez-vous à Vexta quand l&apos;assistant le demande. Vexta vous demandera l&apos;entreprise et si l&apos;assistant peut écrire.
              L&apos;accès donné paraît ensuite dans la liste ci-dessous.
            </p>
          </div>
        )}

        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : !keys || keys.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
            Aucune clé pour l&apos;instant.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {keys.map((key) => (
              <li key={key.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {key.name}
                    <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{key.prefix}…</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {key.viaConnection ? "Connecté avec un compte · " : ""}
                    {key.canWrite ? "Lecture et écriture" : "Lecture seule"} · par {key.createdBy} ·{" "}
                    {key.lastUsedAt
                      ? `utilisée le ${new Date(key.lastUsedAt).toLocaleDateString("fr-CA")}`
                      : "jamais utilisée"}
                  </p>
                </div>
                <Button variant="ghost" size="icon" aria-label={`Révoquer la clé ${key.name}`} onClick={() => setTarget(key)}>
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <Button variant="outline" onClick={() => setCreateOpen(true)} disabled={availability ? !availability.included : false}>
          <Plus />
          Créer une clé
        </Button>
      </CardContent>

      <Dialog open={createOpen} onOpenChange={closeCreate}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{secret ? "Votre clé MCP" : "Nouvelle clé MCP"}</DialogTitle>
            <DialogDescription>
              {secret
                ? "Copiez-la maintenant : elle ne sera plus jamais affichée. Si vous la perdez, révoquez-la et créez-en une autre."
                : "Elle agira en votre nom, avec vos droits dans cette entreprise."}
            </DialogDescription>
          </DialogHeader>

          {secret ? (
            <div className="min-w-0 space-y-4">
              <CopyField id="mcp-secret" label="Clé" value={secret} />
              {endpoint && <McpSetupGuide endpoint={endpoint} secret={secret} />}
            </div>
          ) : (
            <div className="space-y-4">
              <Field>
                <FieldLabel htmlFor="mcp-key-name">
                  Nom
                  <RequiredMark />
                </FieldLabel>
                <Input
                  id="mcp-key-name"
                  value={name}
                  maxLength={100}
                  placeholder={ex("Agent de comptabilité")}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>
              <Field orientation="horizontal">
                <Checkbox id="mcp-key-write" checked={canWrite} onCheckedChange={(checked) => setCanWrite(checked === true)} />
                <FieldLabel htmlFor="mcp-key-write" className="font-normal">
                  Permettre l&apos;écriture (créer et modifier)
                </FieldLabel>
              </Field>
            </div>
          )}

          <DialogFooter>
            {secret ? (
              <DialogClose render={<Button type="button" />}>J&apos;ai copié la clé</DialogClose>
            ) : (
              <>
                <DialogClose render={<Button type="button" variant="outline" />}>Annuler</DialogClose>
                <Button type="button" onClick={onCreate} disabled={!name.trim() || create.isPending}>
                  {create.isPending && <Spinner />}
                  Créer la clé
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={Boolean(target)}
        onOpenChange={(open) => !open && setTarget(undefined)}
        title="Révoquer cette clé ?"
        description={`Le système qui utilise « ${target?.name ?? ""} » perdra l'accès immédiatement.`}
        onConfirm={onRevoke}
        pending={revoke.isPending}
      />
    </Card>
  );
}

/** Copies, then says so, and does not fail loudly where the browser refuses. */
async function copyText(value: string, message: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  } catch {
    toast.error("Impossible de copier. Sélectionnez le texte et copiez-le vous-même.");
  }
}

interface AppGuide {
  value: string;
  label: string;
  steps: string;
  /** What the main button does: open an install link, or copy then open a settings page. */
  action?: { label: string; href?: string; copy?: string; copied?: string; open?: string };
  copy?: string;
  code?: string;
}

/**
 * How to plug the key into each assistant. Cursor and VS Code take an install link that adds
 * the server by themselves; ChatGPT and Claude have none, so the button copies the address with
 * the key in it and opens the page where it is pasted — that address is then the secret.
 */
function McpSetupGuide({ endpoint, secret }: { endpoint: string; secret: string }) {
  const header = `Bearer ${secret}`;
  const keyedUrl = `${endpoint.replace(/\/$/, "")}/${secret}`;
  const headers = { Authorization: header };
  const cursorLink = `cursor://anysphere.cursor-deeplink/mcp/install?name=vexta&config=${encodeURIComponent(
    btoa(JSON.stringify({ url: endpoint, headers })),
  )}`;
  const vscodeLink = `vscode:mcp/install?${encodeURIComponent(
    JSON.stringify({ name: "vexta", type: "http", url: endpoint, headers }),
  )}`;
  const claudeCode = `claude mcp add --transport http vexta ${endpoint} --header "Authorization: ${header}"`;

  const guides: AppGuide[] = [
    {
      value: "claude",
      label: "Claude",
      steps:
        "Le bouton copie l'adresse et ouvre les connecteurs de Claude. Choisissez « Ajouter un connecteur personnalisé », nommez-le Vexta et collez l'adresse. Il sera offert dans Claude sur le Web, l'application de bureau et le téléphone.",
      action: {
        label: "Ouvrir Claude",
        copy: keyedUrl,
        copied: "Adresse copiée. Collez-la dans le connecteur.",
        open: "https://claude.ai/settings/connectors",
      },
      copy: keyedUrl,
    },
    {
      value: "chatgpt",
      label: "ChatGPT",
      steps:
        "Le bouton copie l'adresse et ouvre les réglages de ChatGPT. Dans Applications et connecteurs, activez le mode développeur, créez un connecteur, collez l'adresse et choisissez « Aucune authentification ».",
      action: {
        label: "Ouvrir ChatGPT",
        copy: keyedUrl,
        copied: "Adresse copiée. Collez-la dans le connecteur.",
        open: "https://chatgpt.com/#settings/Connectors",
      },
      copy: keyedUrl,
    },
    {
      value: "claude-code",
      label: "Claude Code",
      steps: "Collez cette commande dans un terminal :",
      action: { label: "Copier la commande", copy: claudeCode, copied: "Commande copiée." },
      code: claudeCode,
    },
    {
      value: "cursor",
      label: "Cursor",
      steps: "Le bouton ouvre Cursor, qui propose d'ajouter le serveur Vexta. Il ne reste qu'à confirmer.",
      action: { label: "Ajouter à Cursor", href: cursorLink },
    },
    {
      value: "vscode",
      label: "VS Code",
      steps: "Le bouton ouvre VS Code, qui affiche le serveur Vexta à installer. Il ne reste qu'à confirmer.",
      action: { label: "Ajouter à VS Code", href: vscodeLink },
    },
    {
      value: "windsurf",
      label: "Windsurf",
      steps: "Dans mcp_config.json :",
      code: JSON.stringify({ mcpServers: { vexta: { serverUrl: endpoint, headers } } }, null, 2),
    },
    {
      value: "gemini",
      label: "Gemini CLI",
      steps: "Dans ~/.gemini/settings.json :",
      code: JSON.stringify({ mcpServers: { vexta: { httpUrl: endpoint, headers } } }, null, 2),
    },
    {
      value: "autre",
      label: "Autre",
      steps:
        "Tout client MCP « Streamable HTTP » : l'adresse du serveur avec l'en-tête Authorization: Bearer et la clé, ou, s'il ne permet pas d'en-tête, l'adresse avec la clé.",
      copy: keyedUrl,
    },
  ];

  const [chosen, setChosen] = useState(guides[0].value);
  const guide = guides.find((candidate) => candidate.value === chosen) ?? guides[0];

  function runAction() {
    const action = guide.action;
    if (!action || action.href) return;
    // Opened first, in the click itself, or the browser takes it for a pop-up and blocks it.
    if (action.open) window.open(action.open, "_blank", "noopener");
    if (action.copy) void copyText(action.copy, action.copied ?? "Copié.");
  }

  return (
    <Field className="min-w-0">
      <FieldLabel>Brancher la clé</FieldLabel>
      <div role="radiogroup" aria-label="Application" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {guides.map((candidate) => (
          <Button
            key={candidate.value}
            type="button"
            role="radio"
            aria-checked={candidate.value === chosen}
            size="sm"
            variant={candidate.value === chosen ? "secondary" : "outline"}
            className={candidate.value === chosen ? "ring-1 ring-primary/50" : undefined}
            onClick={() => setChosen(candidate.value)}
          >
            {candidate.label}
          </Button>
        ))}
      </div>

      <div className="min-w-0 space-y-3 rounded-lg border border-border p-3">
        <FieldDescription>{guide.steps}</FieldDescription>
        {guide.action &&
          (guide.action.href ? (
            <Button render={<a href={guide.action.href} />} nativeButton={false}>
              <ExternalLink />
              {guide.action.label}
            </Button>
          ) : (
            <Button type="button" onClick={runAction}>
              {guide.action.open ? <ExternalLink /> : <Copy />}
              {guide.action.label}
            </Button>
          ))}
        {guide.copy && <CopyField id={`mcp-${guide.value}`} label="Adresse avec la clé" value={guide.copy} />}
        {guide.code && (
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-muted/40 p-3 text-xs">
            {guide.code}
          </pre>
        )}
      </div>
    </Field>
  );
}
