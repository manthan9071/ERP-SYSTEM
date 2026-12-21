import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ErpProvider } from "@/components/ErpContext";
import { AppShell } from "@/components/AppShell";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Maruti Group ERP — Google Sheets Summary Hub",
  description:
    "Executive summary ERP for Maruti Group (Maruti Fab, Anjani Fab, Anjani Tex, Shyam Polycoat, Maruti Royal Fabric, Maruti Tex Fab, Maruti Creation) powered by year-wise Google Sheets & Supabase PostgreSQL.",
  manifest: "/manifest.json",
  applicationName: "Maruti Group ERP",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Maruti ERP",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0F766E" },
    { media: "(prefers-color-scheme: dark)", color: "#0B1120" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body className="font-sans antialiased bg-[#F6F7F9] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <ErpProvider>
          <AppShell>{children}</AppShell>
        </ErpProvider>
      </body>
    </html>
  );
}
