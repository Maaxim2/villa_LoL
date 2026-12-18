import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./dark.css";
import "./expedition.css";
import "./champions.css";
import "./cities.css";
import "./report.css";
import "./weekends.css";
import "./map/encounters.css";
import { THEME_SCRIPT } from "./theme-script";

export const metadata: Metadata = {
  title: "Villa LoL",
  description: "Explore la carte, relève des défis et collectionne les champions du week-end à la villa.",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "Villa LoL", statusBarStyle: "black-translucent" },
  // Animated SVG crystal (animates in Firefox, first frame elsewhere) + PNG fallbacks for apps.
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: { url: "/icon-180.png", sizes: "180x180" },
  },
};

export const viewport: Viewport = {
  themeColor: "#080f19",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Orbitron:wght@500;600;700;800;900&family=Exo+2:wght@400;500;600;700&family=Cinzel:wght@600;700;900&family=Montserrat:wght@200;300;400;500;600&family=Anton&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
