"use client";

import { Arrow } from "./arrow";
import { SignalArt } from "./signal-art";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Wallet } from "@wallet-standard/base";
import { connectWallet, onWalletsChange, solanaWallets, type Connected } from "@/lib/wallet";
import type { Severity } from "@/lib/types";

const groups = [
  { name: "Wallet tools", items: [
    ["scan", "Scan wallet", "Check holdings and compare exits"],
    ["cleanup", "Cleanup", "Review approvals and reclaim SOL"],
  ] },
  { name: "Research", items: [
    ["token", "Check token", "Inspect risk and wallet connections"],
    ["radar", "Market radar", "Explore new Solana pools"],
    ["replay", "Outpost Replay", "Test a historical exit"],
  ] },
  { name: "Monitoring", items: [
    ["alerts", "Alerts", "Set Telegram protection policies"],
    ["activity", "Activity", "Follow the watcher log"],
    ["performance", "Performance", "Measure warning outcomes"],
  ] },
] as const;

export function SiteHeader({ active, onConnected }: {
  active?: typeof groups[number]["items"][number][0];
  onConnected?: (c: Connected) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  const pinned = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  const show = useCallback((index: number | null, pin = false) => {
    window.clearTimeout(timer.current);
    pinned.current = pin;
    setExpanded(index);
  }, []);
  const close = useCallback(() => {
    show(null);
    setOpen(false);
  }, [show]);
  useEffect(() => {
    function outside(e: Event) {
      if (e.target instanceof Node && !nav.current?.contains(e.target) && !menu.current?.contains(e.target)) close();
    }
    const mobile = matchMedia("(max-width: 980px)");
    mobile.addEventListener("change", close);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      window.clearTimeout(timer.current);
      mobile.removeEventListener("change", close);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [close]);

  return (
    <header id="top" className="masthead" onKeyDown={e => {
      if (e.key !== "Escape") return;
      if (expanded !== null) {
        nav.current?.querySelectorAll<HTMLButtonElement>(".nav-trigger")[expanded].focus();
        show(null);
      } else if (open) {
        close();
        menu.current?.focus();
      }
    }}>
      <Brand />
      <nav ref={nav} id="navigation" className={open ? "expanded" : ""} aria-label="Main">
        {groups.map(({name,items}, i) => {
          const visible = expanded === i;
          return (
            <div key={name} className="nav-group"
              onPointerEnter={e => {
                if (open || e.pointerType !== "mouse") return;
                window.clearTimeout(timer.current);
                if (!visible) timer.current = window.setTimeout(() => show(i), 90);
              }}
              onPointerLeave={e => {
                if (open || e.pointerType !== "mouse") return;
                window.clearTimeout(timer.current);
                if (!pinned.current) timer.current = window.setTimeout(() => show(null), 140);
              }}>
              <button className="nav-trigger" type="button" aria-expanded={visible}
                aria-controls={`nav-links-${i}`} data-active={items.some(([key]) => key === active)}
                onFocus={e => { if (!visible && !open && e.currentTarget.matches(":focus-visible")) show(null); }}
                onClick={() => visible && pinned.current ? show(null) : show(i, true)}
                onKeyDown={e => {
                  if (e.key !== "ArrowDown") return;
                  e.preventDefault();
                  const panel = e.currentTarget.nextElementSibling;
                  show(i, true);
                  requestAnimationFrame(() => panel?.querySelector("a")?.focus());
                }}>
                {name}
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
                  <path d="m3 6 5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
                </svg>
              </button>
              <div className="nav-links" hidden={!visible} id={`nav-links-${i}`}>
                {items.map(([key,label,detail]) => (
                  <Link key={key} href={key === "scan" ? "/" : "/" + key}
                    aria-current={active === key ? "page" : undefined} onClick={close}>
                    <span>{label}<small>{detail}</small></span>
                    <span aria-hidden><Arrow /></span>
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
        <a className="mobile-bot" href={`https://t.me/${BOT}`} target="_blank" rel="noreferrer">Telegram <Arrow /></a>
      </nav>
      <a className="bot" href={`https://t.me/${BOT}`} target="_blank" rel="noreferrer">
        <TelegramIcon /> Telegram
      </a>
      <ConnectButton onConnected={onConnected ?? (c => router.push("/?wallet=" + c.address))} />
      <button ref={menu} type="button" className="menu" aria-controls="navigation" aria-label="Toggle navigation"
        aria-expanded={open} onClick={() => {
          if (open) return close();
          setOpen(true);
          requestAnimationFrame(() => nav.current?.querySelector("button")?.focus());
        }}>
        <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="2">
          <path d={open ? "M5 5l14 14M5 19L19 5" : "M2 8h20M2 16h20"} />
        </svg>
      </button>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-wrap">
        <div className="footer-top">
          <div className="footer-about">
            <Brand />
            <p>Token risk checks and Telegram alerts for your Solana wallet.</p>
            <a href={`https://t.me/${BOT}`} target="_blank" rel="noreferrer" className="footer-bot">
              <TelegramIcon /> Open in Telegram
            </a>
          </div>
          <nav aria-label="Wallet tools">
            <h2>Wallet tools</h2>
            <Link href="/#scan">Scan wallet</Link>
            <Link href="/token">Check token</Link>
            <Link href="/cleanup">Cleanup</Link>
          </nav>
          <nav aria-label="Monitoring">
            <h2>Monitoring</h2>
            <Link href="/#how">What we check</Link>
            <Link href="/alerts">Set up alerts</Link>
            <Link href="/activity">Activity log</Link>
            <Link href="/radar">Market radar</Link>
            <Link href="/replay">Outpost Replay</Link>
            <Link href="/performance">Agent performance</Link>
          </nav>
          <a href="#top" className="to-top" aria-label="Back to top">
            <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" fill="none" aria-hidden>
              <path d="M12 21V3m-8 8 8-8 8 8" />
            </svg>
          </a>
        </div>
        <SignalArt />
        <div className="footer-bottom">
          <p>© {new Date().getFullYear()} Outpost</p>
          <p><a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko</a> · <a href="https://jup.ag/" target="_blank" rel="noreferrer">Swaps by Jupiter</a></p>
          <p>For information only.</p>
        </div>
      </div>
    </footer>
  );
}

/** The bot's Telegram username (public; same as TELEGRAM_BOT_USERNAME on the server). */
export const BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || "GetOutpostBot";

function TelegramIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M21.9 4.3 18.6 19.8c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2L5.9 13.3 1 11.8c-1.1-.3-1.1-1.1.2-1.6L20.5 2.8c.9-.3 1.7.2 1.4 1.5z" />
    </svg>
  );
}

function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Outpost home">
      <svg viewBox="0 0 1361 329" width="144" height="35" aria-hidden>
        <use href="/brand/outpost.svg#logo" />
      </svg>
    </Link>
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
    <span className={`inline-flex h-5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[12px] font-medium leading-4 ${LEVEL[level].cls}`}>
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
    <div className="relative" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }} onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}>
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
