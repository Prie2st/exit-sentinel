"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConnectButton, LevelBadge, LEVEL, SiteFooter, SiteHeader, signedPct, shortAddr, Spinner, TokenIcon, usd } from "@/components/ui";
import { SEVERITY_RANK, type Severity, type TokenRisk, type WalletScan } from "@/lib/types";
import type { Connected } from "@/lib/wallet";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// Public wallets of ordinary traders, for trying it without connecting.
const EXAMPLES = [
  { label: "Meme-coin trader", address: "DuEVXPCXvxKb66UMzqgNom4hxxXgU38SSzvrHgTEFvVn" },
  { label: "Small holder", address: "AbMD9q8RaGdcALfVCcNb4ridX5F5pjHzfDKQBbK652T4" },
];

export default function ScanPage() {
  const [address, setAddress] = useState("");
  const [connected, setConnected] = useState<Connected | null>(null);
  const [scan, setScan] = useState<WalletScan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async (wallet: string) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    setError(null);
    setScan(null);
    const url = new URL(window.location.href);
    url.searchParams.set("wallet", wallet);
    window.history.replaceState(null, "", url);
    try {
      const r = await (await fetch(`/api/scan?wallet=${wallet}`, { signal: ac.signal })).json();
      if (r.error) throw new Error(r.error);
      setScan(r);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      if (abortRef.current === ac) setLoading(false);
    }
  }, []);

  // Shared links (?wallet=...) open straight into a scan.
  useEffect(() => {
    const id = setTimeout(() => {
      const w = new URLSearchParams(window.location.search).get("wallet");
      if (w && BASE58.test(w)) {
        setAddress(w);
        run(w);
      }
    }, 0);
    return () => clearTimeout(id);
  }, [run]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const a = address.trim();
    if (!BASE58.test(a)) return setError("That doesn't look like a Solana wallet address.");
    run(a);
  };

  return (
    <>
      <SiteHeader active="scan" />
      <main className="mx-auto w-full max-w-[1120px] px-4 sm:px-6">
        <section className="pt-16 pb-10 text-center sm:pt-24">
          <h1 className="mx-auto max-w-3xl text-[clamp(2.25rem,1.4rem+3vw,3.5rem)] font-medium leading-[1.05] tracking-[-0.035em] text-ink-strong text-balance">
            Know when to get out.
          </h1>
          <p className="mx-auto mt-5 max-w-[640px] text-[18px] leading-7 tracking-[-0.01em] text-ink-subtle text-pretty">
            Exit Sentinel checks every token in your Solana wallet for the signs that usually come before a loss: the creator selling, holders
            leaving, liquidity that can be pulled. Plain English, with the evidence, and a one-tap exit to USDC.
          </p>
        </section>

        <form onSubmit={submit} className="mx-auto max-w-[760px] rounded-xl bg-canvas p-4 shadow-md sm:p-5">
          <label htmlFor="wallet" className="mb-2 block text-[13px] font-medium leading-4 text-ink-strong">
            Solana wallet
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="wallet"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Paste any Solana wallet address"
              spellCheck={false}
              autoComplete="off"
              className="addr h-11 w-full min-w-0 shrink-0 sm:h-10 sm:w-auto sm:flex-1 rounded-control border border-control-border bg-canvas px-3 font-mono text-[13px] text-ink-strong outline-none placeholder:font-sans placeholder:text-[14px] placeholder:text-ink-subtle hover:border-ink-subtle focus:border-primary"
            />
            <ConnectButton
              onConnected={(c) => {
                setConnected(c);
                setAddress(c.address);
                run(c.address);
              }}
            />
            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="h-11 whitespace-nowrap rounded-control bg-primary px-4 text-[14px] font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50 sm:h-10"
            >
              {loading ? "Scanning…" : "Scan my tokens"}
            </button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px] text-ink-subtle">
            Try an example:
            {EXAMPLES.map((ex) => (
              <button
                key={ex.address}
                type="button"
                onClick={() => {
                  setAddress(ex.address);
                  run(ex.address);
                }}
                className="h-7 rounded-full border border-hairline-strong px-3 text-[13px] text-ink hover:bg-surface-2"
              >
                {ex.label}
              </button>
            ))}
          </div>
          <p className="mt-3 text-[12px] leading-4 text-ink-subtle">Read-only. Scanning never asks you to sign anything.</p>
        </form>

        {loading && (
          <div className="mx-auto mt-10 flex max-w-md items-center justify-center gap-2 text-[13px] text-ink" aria-live="polite">
            <Spinner /> Checking creators, holders, liquidity and trading for each token…
          </div>
        )}

        {error && !loading && (
          <div className="mx-auto mt-8 flex max-w-[760px] items-start gap-2 rounded-lg bg-danger-fill px-4 py-3 text-[14px] text-on-danger" role="alert">
            <span aria-hidden className="font-medium">!</span>
            <span>{error}</span>
          </div>
        )}

        {scan && <Results scan={scan} connected={connected} />}

        <HowItWorks />
      </main>
      <SiteFooter />
    </>
  );
}

function Results({ scan, connected }: { scan: WalletScan; connected: Connected | null }) {
  const counts = (lvl: Severity) => scan.tokens.filter((t) => t.level === lvl).length;
  const flagged = scan.tokens.filter((t) => SEVERITY_RANK[t.level] >= SEVERITY_RANK.high).length;

  if (scan.tokens.length === 0) {
    return (
      <section className="mx-auto mt-12 max-w-md rounded-lg border border-hairline px-6 py-10 text-center">
        <h2 className="text-[16px] font-medium leading-5 text-ink-strong">Nothing to watch here</h2>
        <p className="mt-1.5 text-[14px] text-ink-subtle">This wallet holds no tokens besides SOL and stablecoins (or none worth over $0.50).</p>
      </section>
    );
  }

  return (
    <section className="mt-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[12px] text-ink-subtle">{shortAddr(scan.wallet)}</p>
          <h2 className="mt-1 text-[24px] font-medium leading-[30px] tracking-[-0.02em] text-ink-strong">
            {flagged === 0 ? "No token needs urgent action" : `${flagged} of ${scan.tokens.length} tokens need your attention`}
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/cleanup?wallet=${scan.wallet}`}
            className="inline-flex h-8 items-center rounded-control border border-hairline-strong bg-canvas px-3 text-[13px] font-medium text-ink-strong hover:bg-surface-2"
          >
            Clean up wallet
          </Link>
          <Link
            href={`/alerts?wallet=${scan.wallet}`}
            className="inline-flex h-8 items-center rounded-control bg-inverse px-3 text-[13px] font-medium text-on-inverse hover:bg-inverse-hover"
          >
            Watch this wallet on Telegram
          </Link>
        </div>
      </div>

      {/* KPI row: unboxed stats split by hairlines. */}
      <div className="mt-6 grid grid-cols-2 overflow-hidden rounded-lg border border-hairline sm:grid-cols-4">
        <Stat label="Wallet value" value={usd(scan.totalValueUsd)} />
        <Stat label="In high-risk tokens" value={usd(scan.atRiskValueUsd)} tone={scan.atRiskValueUsd > 0 ? "danger" : undefined} />
        <Stat label="Tokens checked" value={String(scan.tokens.length)} />
        <div className="border-t border-hairline p-4 sm:border-l sm:border-t-0">
          <p className="text-[12px] font-medium leading-4 text-ink-subtle">By level</p>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
            {(["critical", "high", "medium", "low"] as Severity[]).map((l) => (
              <span key={l} className="num inline-flex items-center gap-1.5 text-ink">
                <span className={`h-1.5 w-1.5 rounded-full ${LEVEL[l].dot}`} aria-hidden />
                {counts(l)} {LEVEL[l].label.toLowerCase()}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border border-hairline">
        {scan.tokens.map((t) => (
          <TokenRow key={t.mint} t={t} wallet={scan.wallet} canExit={connected?.address === scan.wallet} />
        ))}
      </div>
      {scan.skipped.length > 0 && <p className="mt-3 text-[12px] text-ink-subtle">Not checked (smaller holdings): {scan.skipped.map((s) => s.symbol).join(", ")}.</p>}
      <p className="mt-2 text-[12px] text-ink-subtle">Checked {new Date(scan.scannedAt).toLocaleString()}. SOL and stablecoins are not scanned.</p>
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "danger" }) {
  return (
    <div className="border-hairline p-4 [&:nth-child(2)]:border-l [&:nth-child(3)]:border-t sm:[&:nth-child(3)]:border-l sm:[&:nth-child(3)]:border-t-0">
      <p className="text-[12px] font-medium leading-4 text-ink-subtle">{label}</p>
      <p className={`num mt-1 text-[24px] font-medium leading-[30px] tracking-[-0.02em] ${tone === "danger" ? "text-on-danger" : "text-ink-strong"}`}>{value}</p>
    </div>
  );
}

function TokenRow({ t, wallet, canExit }: { t: TokenRisk; wallet: string; canExit: boolean }) {
  const [open, setOpen] = useState(SEVERITY_RANK[t.level] >= SEVERITY_RANK.high);
  const top = t.signals[0];
  return (
    <div className="border-b border-hairline last:border-0">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface">
        <TokenIcon image={t.image} symbol={t.symbol} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-[14px] font-medium text-ink-strong">{t.symbol}</span>
            <LevelBadge level={t.level} />
          </span>
          <span className="block truncate text-[13px] text-ink-subtle">{top ? top.title : "Nothing alarming in creator, holder, liquidity or trading data"}</span>
        </span>
        <span className="num text-right">
          <span className="block text-[14px] text-ink-strong">{usd(t.valueUsd)}</span>
          <span className="block text-[12px] text-ink-subtle">24h {signedPct(t.facts.priceChange?.h24 ?? null)}</span>
        </span>
        <span className={`text-ink-subtle transition-transform duration-150 ease-out ${open ? "rotate-90" : ""}`} aria-hidden>
          ›
        </span>
      </button>
      {open && (
        <div className="border-t border-hairline bg-surface px-4 py-4">
          {t.signals.length > 0 ? (
            <ul className="space-y-3">
              {t.signals.map((s) => (
                <li key={s.id} className="flex gap-3">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${LEVEL[s.severity].dot}`} aria-hidden />
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-ink-strong">
                      {s.title} <span className="sr-only">({s.severity})</span>
                    </p>
                    <p className="text-[14px] text-ink">{s.detail}</p>
                    {s.evidence.length > 0 && (
                      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                        {s.evidence.map((e) =>
                          e.href ? (
                            <a key={e.label + e.href} href={e.href} target="_blank" rel="noreferrer" className="text-primary-hover hover:underline">
                              {e.label} ↗
                            </a>
                          ) : (
                            <span key={e.label} className="text-ink-subtle">
                              {e.label}
                            </span>
                          ),
                        )}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-ink">No red flags right now. Liquidity, holders, creator activity and trading all look normal.</p>
          )}

          <dl className="num mt-4 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-hairline pt-4 text-[13px] sm:grid-cols-4">
            <Fact k="Liquidity" v={t.facts.liquidityUsd !== null ? usd(t.facts.liquidityUsd) : "—"} />
            <Fact k="Liquidity locked" v={t.facts.lockedLiquidityPct !== null ? `${t.facts.lockedLiquidityPct.toFixed(0)}%` : "—"} />
            <Fact k="Holders" v={t.facts.holders !== null ? `${t.facts.holders.toLocaleString("en-US")} (${signedPct(t.facts.holdersChange24hPct)} 24h)` : "—"} />
            <Fact k="Top 10 hold" v={t.facts.top10Pct !== null ? `${t.facts.top10Pct.toFixed(0)}%` : "—"} />
            <Fact k="Price 1h / 24h" v={t.facts.priceChange ? `${signedPct(t.facts.priceChange.h1)} / ${signedPct(t.facts.priceChange.h24)}` : "—"} />
            <Fact k="Creator holds" v={t.facts.creatorHoldingPct !== null ? `${t.facts.creatorHoldingPct.toFixed(1)}%` : "—"} />
            <Fact k="Your balance" v={t.balance ? t.balance.toLocaleString("en-US", { maximumFractionDigits: 4 }) : "—"} />
            <Fact k="Token" v={shortAddr(t.mint)} mono />
          </dl>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={`/exit?mint=${t.mint}&wallet=${wallet}`}
              className={`inline-flex h-8 items-center rounded-control px-3 text-[13px] font-medium ${
                SEVERITY_RANK[t.level] >= SEVERITY_RANK.high ? "bg-primary text-on-primary hover:bg-primary-hover" : "border border-hairline-strong bg-canvas text-ink-strong hover:bg-surface-2"
              }`}
            >
              {canExit ? "Exit to USDC" : "Plan an exit to USDC"}
            </Link>
            {t.facts.mainPool && (
              <a
                href={`https://www.geckoterminal.com/solana/pools/${t.facts.mainPool.address}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center rounded-control border border-hairline-strong bg-canvas px-3 text-[13px] font-medium text-ink-strong hover:bg-surface-2"
              >
                Chart ↗
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Fact({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-ink-subtle">{k}</dt>
      <dd className={`truncate text-ink-strong ${mono ? "font-mono text-[12px]" : ""}`}>{v}</dd>
    </div>
  );
}

function HowItWorks() {
  const items = [
    ["The creator is selling", "We watch the wallet that launched the token and flag its sales, with links to each transaction."],
    ["Holders are leaving", "A falling holder count is often the first sign, before the price moves."],
    ["Liquidity can be pulled", "Unlocked liquidity on a young pool means whoever added it can take it away."],
    ["Too few hold too much", "When 10 wallets own most of the supply, any one of them can crash it."],
    ["Selling pressure right now", "Sellers outnumbering buyers and a fast price drop on the main pool."],
    ["Can you actually get out?", "Your position compared with the token's liquidity, and freeze or honeypot risks."],
  ];
  return (
    <section id="how" className="mt-24 border-t border-hairline pt-10">
      <div className="grid gap-6 md:grid-cols-[5fr_7fr]">
        <h2 className="text-[24px] font-medium leading-[30px] tracking-[-0.02em] text-ink-strong text-balance">
          What we check <span className="text-ink-subtle">for every token you hold.</span>
        </h2>
        <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          {items.map(([t, d]) => (
            <div key={t}>
              <dt className="text-[14px] font-medium text-ink-strong">{t}</dt>
              <dd className="mt-1 text-[14px] text-ink-subtle">{d}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="mt-8 text-[12px] leading-4 text-ink-subtle">
        All data from CoinGecko&apos;s onchain API: token info, top holders, holder history, pools, trades and the creator&apos;s wallet trades.
        Signals point to risk; they can&apos;t predict the future.
      </p>
    </section>
  );
}
