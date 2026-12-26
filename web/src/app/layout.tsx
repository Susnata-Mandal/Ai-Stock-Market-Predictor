import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { Suspense } from "react";
import CandleCursor from "@/components/CandleCursor";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { THEME_SCRIPT } from "@/lib/theme-script";
import "./globals.css";

// One typeface at three widths. It has the rupee sign and numbers of equal width, so prices line up.
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin", "latin-ext"], axes: ["wdth"] });

export const metadata: Metadata = {
  title: "AI Stock Market Predictor",
  description: "Next-day and long-term forecasts for Indian and US stocks, with honest accuracy.",
};
export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ede9f2" }, { media: "(prefers-color-scheme: dark)", color: "#170f1e" }],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <Suspense fallback={<div className="h-16" />}><SiteHeader /></Suspense>
        <main className="flex-1">{children}</main>
        <SiteFooter />
        <CandleCursor />
      </body>
    </html>
  );
}
