import type { Metadata, Viewport } from "next";
import "@fontsource-variable/roboto";
import "@fontsource-variable/azeret-mono";
import "./globals.css";
import "./tools.css";

export const metadata: Metadata = {
  title: "Exit Sentinel: know when a token you hold turns dangerous",
  description:
    "Exit Sentinel watches the tokens in your Solana wallet for the signs that come before losses: the creator selling, holders leaving, liquidity that can be pulled. Plain English, with evidence, and a one-tap exit.",
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
