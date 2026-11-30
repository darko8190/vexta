import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ServiceWorker } from "@/components/pwa/service-worker";
import { Providers } from "@/lib/providers";
import { BrandTheme } from "@/components/layout/brand-theme";
import { apiBaseUrl } from "@/lib/session";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Vexta",
  description: "Vexta — plateforme de gestion de clients, projets et facturation.",
  // Points at the route, not at app/icon.png, so the super admin's uploaded icon becomes the
  // browser tab icon too. The route falls back to that same bundled file when nothing is set.
  icons: { icon: "/branding/icon", apple: "/branding/icon" },
  // iOS has no manifest support worth the name: without these the app opens in a Safari tab
  // with its address bar, and the home screen reads "Vexta — plateforme de gestion…".
  appleWebApp: {
    capable: true,
    title: "Vexta",
    // The app paints its own background behind the status bar, so the bar only has to borrow it
    // rather than draw a band of its own.
    statusBarStyle: "default",
  },
};

// Both drawn from --background in globals.css, one per theme, so the browser chrome and the OS
// task switcher match the app instead of framing a dark screen in white.
export const viewport: Viewport = {
  // An app, not a document: no pinch zoom, and no jump in when a field takes focus.
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f9fafb" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0d12" },
  ],
};

/**
 * The site's default colour, chosen by the super admin in Apparence. Read once a minute rather
 * than on every page, and Vexta's own blue whenever the API cannot be reached.
 */
async function platformColor(): Promise<string | null> {
  try {
    const response = await fetch(`${apiBaseUrl()}/api/branding/couleur`, { next: { revalidate: 60 } });
    if (!response.ok) return null;
    return ((await response.json()) as { color: string | null }).color;
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const color = await platformColor();
  return (
    // suppressHydrationWarning: next-themes writes the theme class onto <html> before
    // React hydrates, so the server markup and the client tree differ by design.
    <html
      lang="fr"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {/* First in the page, so a company's own colour, loaded later, still wins. */}
        <BrandTheme color={color} />
        <Providers>
          <TooltipProvider>{children}</TooltipProvider>
        </Providers>
        <Toaster richColors position="top-right" />
        <ServiceWorker />
      </body>
    </html>
  );
}
