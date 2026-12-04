"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plug, ShieldCheck, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useWorkspacesQuery } from "@/hooks/use-workspaces";
import { ApiError, api, buildQuery } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

interface OAuthRequest {
  clientName: string;
  redirectHost: string;
  included: boolean;
  companyName: string;
}

/**
 * « Autoriser Claude à accéder à Vexta ? » — where an assistant connecting to Vexta's MCP
 * server by OAuth sends the person (see OAuthController on the API). Signed in, in a company,
 * they say yes or no; either way they go back to the assistant with the answer.
 */
export default function AuthorizePage() {
  return (
    <AuthCard>
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <AuthorizePanel />
      </Suspense>
    </AuthCard>
  );
}

function AuthorizePanel() {
  const params = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading, refresh } = useAuth();
  const [canWrite, setCanWrite] = useState(false);
  const [deciding, setDeciding] = useState<"oui" | "non" | null>(null);
  const [switching, setSwitching] = useState(false);

  const clientId = params.get("client_id") ?? "";
  const redirectUri = params.get("redirect_uri") ?? "";

  // Not signed in: to the sign-in page, and back here after.
  useEffect(() => {
    if (!loading && !user) {
      router.replace(`/connexion?retour=${encodeURIComponent(`/autoriser?${params.toString()}`)}`);
    }
  }, [loading, user, router, params]);

  const inCompany = Boolean(user?.tenantId) && user?.tenantKind === "Business" && user?.role !== "Client";
  const { data: workspaces } = useWorkspacesQuery(Boolean(user));
  const companies = (workspaces ?? []).filter((workspace) => workspace.kind === "Business");

  const request = useQuery({
    queryKey: ["oauth-demande", user?.tenantId, clientId, redirectUri],
    queryFn: () =>
      api.get<OAuthRequest>(`oauth/demande${buildQuery({ client_id: clientId, redirect_uri: redirectUri })}`),
    enabled: inCompany && clientId !== "" && redirectUri !== "",
    retry: false,
  });

  // The company the access is for is the one the person is in: switched here without leaving
  // the page, since the usual switcher sends them to the dashboard.
  async function switchTo(tenantId: string) {
    setSwitching(true);
    try {
      const response = await fetch("/api/auth/espaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId }),
      });
      if (!response.ok) throw new Error();
      queryClient.clear();
      await refresh();
    } catch {
      toast.error("Impossible d'ouvrir cette entreprise.");
    } finally {
      setSwitching(false);
    }
  }

  async function decide(approve: boolean) {
    setDeciding(approve ? "oui" : "non");
    try {
      const result = await api.post<{ redirectUrl: string }>("oauth/decision", {
        clientId,
        redirectUri,
        codeChallenge: params.get("code_challenge"),
        codeChallengeMethod: params.get("code_challenge_method"),
        state: params.get("state"),
        scope: params.get("scope"),
        resource: params.get("resource"),
        approve,
        canWrite,
      });
      window.location.href = result.redirectUrl;
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "La réponse n'a pas pu être envoyée.");
      setDeciding(null);
    }
  }

  if (loading || !user) return <Skeleton className="h-40 w-full" />;

  if (!clientId || !redirectUri) {
    return (
      <Notice
        title="Demande incomplète"
        text="Ce lien de connexion ne vient pas d'une application. Recommencez la connexion depuis votre assistant IA."
      />
    );
  }

  const companyPicker =
    companies.length > 1 ? (
      <Field>
        <FieldLabel htmlFor="oauth-company">Entreprise</FieldLabel>
        <Select
          value={inCompany ? user.tenantId : null}
          onValueChange={(next) => next && next !== user.tenantId && void switchTo(next)}
          disabled={switching || deciding !== null}
        >
          <SelectTrigger id="oauth-company" className="w-full">
            <SelectValue>
              {(current: string | null) =>
                companies.find((company) => company.tenantId === current)?.name ?? "Choisir une entreprise"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {companies.map((company) => (
              <SelectItem key={company.tenantId} value={company.tenantId}>
                {company.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    ) : null;

  if (!inCompany) {
    return (
      <div className="space-y-4">
        <Notice
          title="Choisissez une entreprise"
          text={
            companies.length > 0
              ? "L'assistant se connecte à une entreprise. Choisissez celle à laquelle il aura accès."
              : "L'assistant se connecte à une entreprise, et votre compte n'en a aucune."
          }
        />
        {companies.length > 0 && (
          <div className="space-y-2">
            {companies.map((company) => (
              <Button
                key={company.tenantId}
                variant="outline"
                className="w-full justify-start"
                disabled={switching}
                onClick={() => void switchTo(company.tenantId)}
              >
                {company.name}
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (request.isPending || switching) return <Skeleton className="h-40 w-full" />;

  if (request.isError) {
    return (
      <div className="space-y-4">
        <Notice
          title="Connexion impossible"
          text={request.error instanceof ApiError ? request.error.message : "La demande n'a pas pu être lue."}
        />
        {companyPicker}
      </div>
    );
  }

  const ask = request.data;

  if (!ask.included) {
    return (
      <div className="space-y-4">
        <Notice
          title="Pas inclus dans votre forfait"
          text={`La connexion d'un assistant IA (MCP) ne fait pas partie du forfait de ${ask.companyName}.`}
        />
        {companyPicker}
        <Button variant="outline" className="w-full" disabled={deciding !== null} onClick={() => void decide(false)}>
          Retourner à {ask.clientName}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Plug className="size-5" />
        </span>
        <h1 className="text-lg font-semibold text-foreground">
          Autoriser {ask.clientName} à accéder à {ask.companyName} ?
        </h1>
        <p className="text-sm text-muted-foreground">
          Il travaillera dans Vexta en votre nom, avec vos droits : il verra ce que vous voyez, rien de plus.
        </p>
      </div>

      {companyPicker}

      <Field orientation="horizontal">
        <Checkbox id="oauth-write" checked={canWrite} onCheckedChange={(checked) => setCanWrite(checked === true)} />
        <div>
          <FieldLabel htmlFor="oauth-write" className="font-normal">
            Permettre de créer et de modifier
          </FieldLabel>
          <FieldDescription>Sans cette case, il ne fait que lire. Il ne peut jamais rien supprimer.</FieldDescription>
        </div>
      </Field>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        <span>
          Vous serez renvoyé vers {ask.redirectHost}. L&apos;accès se retire en tout temps dans Paramètres › Clés MCP.
        </span>
      </p>

      <div className="flex flex-col gap-2">
        <Button className="w-full" disabled={deciding !== null} onClick={() => void decide(true)}>
          {deciding === "oui" && <Spinner />}
          Autoriser
        </Button>
        <Button variant="outline" className="w-full" disabled={deciding !== null} onClick={() => void decide(false)}>
          {deciding === "non" && <Spinner />}
          Refuser
        </Button>
      </div>
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <TriangleAlert className="size-5" />
      </span>
      <h1 className="text-lg font-semibold text-foreground">{title}</h1>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
