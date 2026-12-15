"use client";

import Link from "next/link";
import { Metric } from "@/components/tools";
import { ExitIntelligence } from "@/components/exit-intelligence";
import { RiskChecks } from "@/components/risk-checks";
import { FeatureExplorer } from "@/components/feature-explorer";
import "./explorer.css";
import { SignalArt } from "@/components/signal-art";
import { useCallback, useEffect, useRef, useState } from "react";
import { LevelBadge, LEVEL, SiteFooter, SiteHeader, signedPct, shortAddr, Spinner, TokenIcon, usd } from "@/components/ui";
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

  const compact = !!(loading || scan || error);
  return (
    <>
      <SiteHeader active="scan" onConnected={c => {
        setConnected(c);
        setAddress(c.address);
        run(c.address);
      }} />
      <main>
        <section id="scan" className={compact ? "hero compact" : "hero"}>
          {compact ? <h1>Wallet scan<span>.</span></h1> : (
            <>
              <SignalArt index="terrain" />
              <h1>Know when<br />to get out<span>.</span></h1>
              <p className="intro">Spot risky Solana tokens, set Telegram alerts and see how much you could get back in USDC.</p>
            </>
          )}
          <form onSubmit={submit}>
            <div className="scanner">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                <path d="M20 8V6a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h16v11H5a3 3 0 0 1-3-3V7" transform="translate(0 -1)" strokeLinejoin="round"/>
                <circle cx="16.5" cy="14.5" r="1.5" fill="currentColor" stroke="none"/>
              </svg>
              <input id="wallet" aria-label="Solana wallet address" value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Paste Solana wallet address" spellCheck={false} autoComplete="off" />
              <button type="submit" disabled={loading} aria-busy={loading}>
                {loading ? "Scanning…" : "Scan wallet"}
                <svg width="19" height="19" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.8" fill="none" aria-hidden>
                  <path d="M2 10h15m-6-6 6 6-6 6"/>
                </svg>
              </button>
            </div>
            {!compact && <div className="examples">
              Try an example
              {EXAMPLES.map(ex =>
                <button key={ex.address} type="button" onClick={() => {
                  setAddress(ex.address);
                  run(ex.address);
                }}>{ex.label}</button>
              )}
            </div>}
          </form>
          {!compact && (
            <a className="down" href="#explore">
              Explore tools
              <svg width="22" height="22" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden>
                <path d="M10 2v15m-6-6 6 6 6-6" />
              </svg>
            </a>
          )}
        </section>
        <div className="mx-auto w-full max-w-[1120px] px-4 sm:px-6">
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

          <FeatureExplorer hasResults={!!scan?.tokens.length} />
          <RiskChecks />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function Results({ scan, connected }: { scan: WalletScan; connected: Connected | null }) {
  const [filter, setFilter] = useState<Severity | "all">("all");
  const levels: Severity[] = ["critical", "high", "medium", "low"];
  const counts = (lvl: Severity) => scan.tokens.filter((t) => t.level === lvl).length;
  const flagged = scan.tokens.filter((t) => SEVERITY_RANK[t.level] >= SEVERITY_RANK.high).length;

  if (scan.tokens.length === 0) {
    return (
      <section className="unavailable empty-scan">
        <h2 className="text-[16px] font-medium leading-5 text-ink-strong">Nothing to watch here</h2>
        <p className="mt-1.5 text-[14px] text-ink-subtle">This wallet holds no tokens besides SOL and stablecoins (or none worth over $0.50).</p>
      </section>
    );
  }

  return (
    <section className="report wallet-report">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[12px] text-ink-subtle">{shortAddr(scan.wallet)}</p>
          <h2 className="mt-1 text-[24px] font-medium leading-[30px] tracking-[-0.02em] text-ink-strong">
            {flagged === 0 ? "No token needs urgent action" : `${flagged} token${flagged === 1 ? " needs" : "s need"} your attention`}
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
            Set up alerts
          </Link>
        </div>
      </div>

      <div className="metrics">
        <Metric label="Wallet value" value={usd(scan.totalValueUsd)} />
        <Metric label="At high risk" value={usd(scan.atRiskValueUsd)} danger={scan.atRiskValueUsd > 0} />
        <Metric label="Tokens checked" value={String(scan.tokens.length)} />
        <div className="metric">
          <p>Risk breakdown</p>
          <div className="risk-bar">
            {levels.map(level => <span key={level} className={LEVEL[level].dot}
              style={{ flex: counts(level) }} title={`${LEVEL[level].label} · ${counts(level)}`} />)}
          </div>
        </div>
      </div>
      <ExitIntelligence key={scan.scannedAt} scan={scan} />
      <div className="risk-filters" role="group" aria-label="Filter by risk">
        <button aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All tokens <span>{scan.tokens.length}</span></button>
        {levels.map(level => (
          <button key={level} aria-pressed={filter === level} disabled={!counts(level)} onClick={() => setFilter(level)}>
            <i className={LEVEL[level].dot} />{LEVEL[level].label} <span>{counts(level)}</span>
          </button>
        ))}
      </div>
      <div className="token-list">
        {scan.tokens.filter(t => filter === "all" || t.level === filter).map((t) => (
          <TokenRow key={t.mint} t={t} wallet={scan.wallet} canExit={connected?.address === scan.wallet} />
        ))}
      </div>
      {scan.skipped.length > 0 && <p className="mt-3 text-[12px] text-ink-subtle">Not checked (smaller holdings): {scan.skipped.map((s) => s.symbol).join(", ")}.</p>}
      <p className="mt-2 text-[12px] text-ink-subtle">Checked {new Date(scan.scannedAt).toLocaleString()}. SOL and stablecoins are not scanned.</p>
    </section>
  );
}

function TokenRow({ t, wallet, canExit }: { t: TokenRisk; wallet: string; canExit: boolean }) {
  const [open, setOpen] = useState(SEVERITY_RANK[t.level] >= SEVERITY_RANK.high);
  const top = t.signals[0];
  return (
    <div className="token-row">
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
        <div className="token-detail">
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
            <Link className="action secondary" href={`/token?mint=${t.mint}`}>Token report ↗</Link>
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
