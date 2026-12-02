"use client";

import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/lib/auth-context";
import { InAppHistoryTracker } from "@/lib/in-app-history";
import { QueryProvider } from "@/lib/query-provider";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <QueryProvider>
        <AuthProvider>
          <InAppHistoryTracker />
          {children}
        </AuthProvider>
      </QueryProvider>
    </ThemeProvider>
  );
}
