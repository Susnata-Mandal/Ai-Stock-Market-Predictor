import type { Metadata, Viewport } from "next";
import { Bodoni_Moda, Hanken_Grotesk } from "next/font/google";
import { Suspense } from "react";
import Backdrop from "@/components/Backdrop";
import CandleCursor from "@/components/CandleCursor";
import ServerStarting from "@/components/ServerStarting";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { THEME_SCRIPT } from "@/lib/theme-script";
import "./globals.css";

// All text and prices. It has the rupee sign and numbers of equal width, so prices line up.
const body = Hanken_Grotesk({ variable: "--font-body", subsets: ["latin", "latin-ext"] });
// Only for the one italic word in each big heading.
const accent = Bodoni_Moda({ variable: "--font-accent", subsets: ["latin"], style: "italic", weight: "400" });

export const metadata: Metadata = {
  title: "AI Stock Market Predictor",
  description: "Next-day and long-term forecasts for Indian and US stocks, with honest accuracy.",
};
export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#e0ebe5" }, { media: "(prefers-color-scheme: dark)", color: "#07130f" }],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${accent.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <Backdrop />
        <Suspense fallback={<div className="h-16" />}><SiteHeader /></Suspense>
        <main className="flex-1">{children}</main>
        <SiteFooter />
        <ServerStarting />
        <CandleCursor />
      </body>
    </html>
  );
}
