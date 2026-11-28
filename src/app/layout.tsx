import type { Metadata, Viewport } from "next";
import { MotionConfig } from "motion/react";
import "./globals.css";
import { AppShell } from "@/components/ui/AppShell";

export const metadata: Metadata = {
  title: "SonnenFlyer",
  description: "Solar-Flyer planen, tracken und dokumentieren",
  applicationName: "SonnenFlyer",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "SonnenFlyer" },
  icons: {
    // iOS nimmt kein SVG für den Home-Screen; das PNG entsteht in scripts/icons.ts.
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  // Einzelne Zahlen in Berichtstabellen würde iOS sonst zu Telefonnummern machen.
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  // Die App ist ein Shell-Layout; die Chrome-Leisten sitzen in den Safe Areas.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body>
        {/*
          `reducedMotion="user"` schaltet Weg-Animationen ab, sobald das
          System es verlangt — Ein- und Ausblenden bleibt, damit nichts
          sprunghaft erscheint.
        */}
        <MotionConfig reducedMotion="user">
          {children}
          <AppShell />
        </MotionConfig>
      </body>
    </html>
  );
}
