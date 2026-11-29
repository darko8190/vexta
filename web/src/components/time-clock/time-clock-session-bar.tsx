"use client";

import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { timeClockSession } from "@/lib/time-clock";

const ACTIVITY = ["pointerdown", "keydown", "touchstart", "wheel", "scroll"] as const;

/**
 * On a time clock, the employee's session is shared ground: a « Déconnexion » nobody can miss,
 * and a sign-out on its own after the minutes the device was set to without a touch.
 */
export function TimeClockSessionBar() {
  const { user, logout } = useAuth();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [left, setLeft] = useState<number | null>(null);

  // Read after mounting: the flag lives in the device's own storage.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMinutes(timeClockSession());
  }, []);

  useEffect(() => {
    if (!minutes || !user) return;
    let last = Date.now();
    const touch = () => {
      last = Date.now();
    };
    ACTIVITY.forEach((name) => window.addEventListener(name, touch, { passive: true, capture: true }));
    const timer = window.setInterval(() => {
      const remaining = minutes * 60 - Math.floor((Date.now() - last) / 1000);
      setLeft(remaining);
      if (remaining <= 0) {
        window.clearInterval(timer);
        void logout();
      }
    }, 1000);
    return () => {
      ACTIVITY.forEach((name) => window.removeEventListener(name, touch, { capture: true }));
      window.clearInterval(timer);
    };
  }, [minutes, user, logout]);

  if (!minutes || !user) return null;

  return (
    <div className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-primary px-4 py-2 text-primary-foreground">
      <p className="text-sm">
        <span className="font-semibold">
          {user.firstName} {user.lastName}
        </span>{" "}
        · horodateur
        {left != null && left <= 30 && <span className="ml-1">— déconnexion dans {Math.max(0, left)} s</span>}
      </p>
      <Button variant="secondary" size="lg" onClick={() => void logout()} className="font-semibold">
        <LogOut />
        Déconnexion
      </Button>
    </div>
  );
}
