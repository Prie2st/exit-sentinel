import type { Metadata, Viewport } from "next";
import "@fontsource-variable/roboto";
import "@fontsource-variable/azeret-mono";
import "./globals.css";
import "./tools.css";
import "./lab.css";

export const metadata: Metadata = {
  applicationName: "Outpost",
  title: "Outpost · Know when to get out",
  description:
    "Scan your Solana wallet for token risks, get Telegram alerts from Outpost and review a USDC exit before you sign.",
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
