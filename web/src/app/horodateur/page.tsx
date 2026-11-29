"use client";

import { useCallback, useEffect, useState } from "react";
import { Clock, Delete } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { VextaLogo } from "@/components/brand/vexta-logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { setTimeClockKey, setTimeClockSession, timeClockKey } from "@/lib/time-clock";

interface DeviceInfo {
  deviceName: string;
  location: string | null;
  companyName: string;
  inactivityMinutes: number;
}

type Load = { state: "loading" } | { state: "none" } | { state: "error"; message: string } | { state: "ready"; info: DeviceInfo };

/**
 * The time clock: a device left at the shop or on site where employees type their code and land
 * in their own space, as if they had signed in. Pattern: Form (auth) — a centred card, no menu.
 */
export default function TimeClockPage() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    // Opened from Paramètres with ?cle=…: the key is kept on this device and taken out of the
    // address bar, so it is not left in the history for the next person.
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("cle");
    if (fromUrl) {
      setTimeClockKey(fromUrl);
      window.history.replaceState(null, "", "/horodateur");
    }
    // Whoever was on the device is gone once it is back on the code screen.
    setTimeClockSession(null);
    void fetch("/api/auth/logout", { method: "POST" });

    const key = timeClockKey();
    if (!key) {
      // After the effect, not inside it: nothing to fetch, but the same path as an answer.
      void Promise.resolve().then(() => setLoad({ state: "none" }));
      return;
    }
    fetch("/api/horodateur", { headers: { "x-horodateur-cle": key } })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) setLoad({ state: "error", message: data?.message ?? "Cet horodateur n'est pas disponible." });
        else setLoad({ state: "ready", info: data as DeviceInfo });
      })
      .catch(() => setLoad({ state: "error", message: "Le serveur ne répond pas. Réessayez dans un moment." }));
  }, []);

  const submit = useCallback(async () => {
    const key = timeClockKey();
    if (!key || pin.length < 4 || sending) return;
    setSending(true);
    setError(null);
    try {
      const response = await fetch("/api/horodateur", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, pin }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.message ?? "Ce code n'est pas reconnu.");
        setPin("");
        return;
      }
      setTimeClockSession(data.inactivityMinutes ?? 2);
      // A full load, so the whole app starts on this employee's session.
      window.location.href = "/tableau-de-bord";
    } catch {
      setError("Le serveur ne répond pas. Réessayez dans un moment.");
    } finally {
      setSending(false);
    }
  }, [pin, sending]);

  // The keyboard works too, for a device with one.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (/^\d$/.test(event.key)) setPin((current) => (current.length < 8 ? current + event.key : current));
      else if (event.key === "Backspace") setPin((current) => current.slice(0, -1));
      else if (event.key === "Enter") void submit();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [submit]);

  const press = (digit: string) => setPin((current) => (current.length < 8 ? current + digit : current));

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <VextaLogo className="mb-6 w-36" priority />

      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-sm">
        {load.state === "loading" ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : load.state === "none" ? (
          <div className="space-y-2 text-center">
            <Clock className="mx-auto size-8 text-muted-foreground" />
            <h1 className="text-lg font-semibold text-foreground">Cet appareil n&apos;est pas un horodateur</h1>
            <p className="text-sm text-muted-foreground">
              Un administrateur l&apos;ouvre depuis Paramètres › Horodateurs, avec le lien de l&apos;horodateur.
            </p>
          </div>
        ) : load.state === "error" ? (
          <div className="space-y-2 text-center">
            <Clock className="mx-auto size-8 text-muted-foreground" />
            <h1 className="text-lg font-semibold text-foreground">Horodateur indisponible</h1>
            <p className="text-sm text-muted-foreground">{load.message}</p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="text-center">
              <h1 className="text-lg font-semibold text-foreground">{load.info.companyName}</h1>
              <p className="text-sm text-muted-foreground">
                {load.info.deviceName}
                {load.info.location ? ` · ${load.info.location}` : ""}
              </p>
            </div>

            <div>
              <p className="mb-2 text-center text-sm font-medium text-foreground">Entrez votre code</p>
              <div className="flex h-12 items-center justify-center gap-2" aria-live="polite" aria-label={`${pin.length} chiffres entrés`}>
                {Array.from({ length: Math.max(4, pin.length) }).map((_, index) => (
                  <span
                    key={index}
                    className={`size-3.5 rounded-full border ${index < pin.length ? "border-primary bg-primary" : "border-border"}`}
                  />
                ))}
              </div>
              {error && (
                <p className="mt-1 text-center text-sm font-medium text-destructive" role="alert">
                  {error}
                </p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                <Button key={digit} type="button" variant="outline" className="h-14 text-xl" onClick={() => press(digit)}>
                  {digit}
                </Button>
              ))}
              <Button
                type="button"
                variant="ghost"
                className="h-14"
                aria-label="Effacer"
                onClick={() => setPin((current) => current.slice(0, -1))}
              >
                <Delete className="size-5" />
              </Button>
              <Button type="button" variant="outline" className="h-14 text-xl" onClick={() => press("0")}>
                0
              </Button>
              <Button type="button" className="h-14" disabled={pin.length < 4 || sending} onClick={() => void submit()}>
                {sending ? <Spinner /> : "Entrer"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
