"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Wallet } from "@wallet-standard/base";
import { connectWallet, onWalletsChange, solanaWallets, type Connected } from "@/lib/wallet";
import type { Severity } from "@/lib/types";

export function SiteHeader({ active }: { active?: "scan" | "token" | "alerts" | "activity" }) {
  const link = (on: boolean) =>
    `whitespace-nowrap rounded-md px-2 py-1.5 text-[13px] leading-5 sm:px-2.5 sm:text-[14px] ${on ? "bg-surface-2 text-ink-strong" : "text-ink-subtle hover:text-ink-strong"}`;
  return (
    <header className="border-b border-hairline">
      <div className="mx-auto flex h-14 w-full max-w-[1120px] items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" aria-label="Exit Sentinel home" className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[15px] font-medium tracking-[-0.01em] text-ink-strong">
          <Mark />
          <span className="hidden sm:inline">Exit Sentinel</span>
        </Link>
        <nav className="flex items-center gap-0.5 sm:gap-1" aria-label="Main">
          <Link href="/" className={link(active === "scan")} aria-current={active === "scan" ? "page" : undefined}>
            <span className="sm:hidden">Scan</span>
            <span className="hidden sm:inline">Scan wallet</span>
          </Link>
          <Link href="/token" className={link(active === "token")} aria-current={active === "token" ? "page" : undefined}>
            <span className="sm:hidden">Token</span>
            <span className="hidden sm:inline">Check token</span>
          </Link>
          <Link href="/alerts" className={link(active === "alerts")} aria-current={active === "alerts" ? "page" : undefined}>
            Alerts
          </Link>
          <Link href="/activity" className={link(active === "activity")} aria-current={active === "activity" ? "page" : undefined}>
            Activity
          </Link>
          <a
            href={`https://t.me/${BOT}`}
            target="_blank"
            rel="noreferrer"
            aria-label="Open Exit Sentinel in Telegram"
            className="ml-1 inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#229ED9] px-2 text-[13px] font-medium text-white hover:bg-[#1c8cc2] sm:ml-2 sm:px-3 sm:text-[14px]"
          >
            <TelegramIcon />
            <span className="hidden sm:inline">Open in Telegram</span>
          </a>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-hairline">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-2 px-4 py-8 text-[12px] leading-4 text-ink-subtle sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="text-ink hover:text-ink-strong hover:underline">
            Data by CoinGecko API
          </a>{" "}
          · Swaps by Jupiter
        </p>
        <p>Built for the Long Tail hackathon on Solana. Signals, not financial advice.</p>
      </div>
    </footer>
  );
}

/** The bot's Telegram username (public; same as TELEGRAM_BOT_USERNAME on the server). */
export const BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || "ExitSentinelBot";

function TelegramIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M21.9 4.3 18.6 19.8c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2L5.9 13.3 1 11.8c-1.1-.3-1.1-1.1.2-1.6L20.5 2.8c.9-.3 1.7.2 1.4 1.5z" />
    </svg>
  );
}

/** 20px brand mark: a shield with an exit arrow. */
function Mark() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden className="text-ink-strong">
      <path d="M10 1.75 3.5 4.25v5.1c0 4.1 2.8 7.4 6.5 8.9 3.7-1.5 6.5-4.8 6.5-8.9v-5.1z" fill="currentColor" />
      <path d="M7 10h6m-2.5-2.5L13 10l-2.5 2.5" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const LEVEL: Record<Severity, { label: string; cls: string; dot: string }> = {
  critical: { label: "Get out", cls: "bg-danger text-on-primary", dot: "bg-danger" },
  high: { label: "High risk", cls: "bg-danger-fill text-on-danger", dot: "bg-danger" },
  medium: { label: "Watch", cls: "bg-warning-fill text-on-warning", dot: "bg-[#d97706]" },
  low: { label: "No red flags", cls: "bg-success-fill text-on-success", dot: "bg-success" },
};

export function LevelBadge({ level }: { level: Severity }) {
  return (
    <span className={`inline-flex h-5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-2 text-[12px] font-medium leading-4 ${LEVEL[level].cls}`}>
      {LEVEL[level].label}
    </span>
  );
}

export function TokenIcon({ image, symbol, size = 32 }: { image: string | null; symbol: string; size?: number }) {
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image} alt="" width={size} height={size} className="shrink-0 rounded-full bg-surface-2 outline outline-1 -outline-offset-1 outline-black/10" style={{ width: size, height: size }} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-full bg-surface-2 text-[11px] font-medium text-ink-subtle" style={{ width: size, height: size }}>
      {symbol.slice(0, 3)}
    </span>
  );
}

export function Spinner() {
  return <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />;
}

/** "Connect wallet" with a picker when more than one wallet is installed. */
export function ConnectButton({ onConnected, label = "Connect wallet", primary = false }: { onConnected: (c: Connected) => void; label?: string; primary?: boolean }) {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setWallets(solanaWallets()), 0);
    const off = onWalletsChange(() => setWallets(solanaWallets()));
    return () => {
      clearTimeout(id);
      off();
    };
  }, []);

  const pick = async (w: Wallet) => {
    setOpen(false);
    setBusy(true);
    setError(null);
    try {
      onConnected(await connectWallet(w));
    } catch (e) {
      setError((e as Error).message || "Connection cancelled.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => (wallets.length === 1 ? pick(wallets[0]) : setOpen((o) => !o))}
        disabled={busy}
        aria-expanded={open}
        className={`inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control px-4 sm:h-10 text-[14px] font-medium disabled:opacity-50 sm:w-auto ${
          primary ? "bg-primary text-on-primary hover:bg-primary-hover" : "border border-hairline-strong bg-canvas text-ink-strong hover:bg-surface-2"
        }`}
      >
        {busy && <Spinner />}
        {label}
      </button>
      {open && (
        <div className="absolute right-0 z-[60] mt-2 w-64 rounded-lg bg-canvas p-1 shadow-md">
          {wallets.length === 0 ? (
            <p className="p-3 text-[13px] text-ink-subtle">
              No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or paste an address instead.
            </p>
          ) : (
            wallets.map((w) => (
              <button key={w.name} type="button" onClick={() => pick(w)} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] text-ink hover:bg-surface-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={w.icon} alt="" className="h-4 w-4 rounded-xs" />
                {w.name}
              </button>
            ))
          )}
        </div>
      )}
      {error && <p className="mt-2 text-[12px] text-on-danger">{error}</p>}
    </div>
  );
}

export const usd = (n: number) =>
  Math.abs(n) >= 1000 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const signedPct = (n: number | null, d = 1) => {
  if (n === null) return "—";
  const v = Math.abs(n).toFixed(d);
  if (Number(v) === 0) return `${v}%`; // no "−0.0%"
  return `${n > 0 ? "+" : "−"}${v}%`;
};
export const shortAddr = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);
