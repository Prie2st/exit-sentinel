"use client";

import { ToolIntro } from "@/components/tools";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ConnectButton, LevelBadge, LEVEL, SiteFooter, SiteHeader, shortAddr, Spinner, TokenIcon, usd } from "@/components/ui";
import type { TokenRisk } from "@/lib/types";
import { signTransaction, type Connected } from "@/lib/wallet";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type Quote = {
  symbol: string;
  sellAmount: number;
  marketUsd: number;
  outUsdc: number;
  minUsdc: number;
  costPct: number | null;
  priceImpactPct: number | null;
  router: string | null;
  sellTest: { ok: boolean; reason: string | null } | null;
  transaction: string;
  requestId: string;
  expiresAt: number;
};

export default function ExitPage() {
  return (
    <Suspense fallback={null}>
      <Exit />
    </Suspense>
  );
}

function Exit() {
  const params = useSearchParams();
  const mint = params.get("mint") ?? "";
  const wallet = params.get("wallet") ?? "";
  const valid = BASE58.test(mint) && BASE58.test(wallet);

  const [risk, setRisk] = useState<TokenRisk | null>(null);
  const [connected, setConnected] = useState<Connected | null>(null);
  const [pct, setPct] = useState<25 | 50 | 100>(100);
  const [blinkCopied, setBlinkCopied] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [busy, setBusy] = useState<null | "sign" | "send">(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ signature: string; received: number | null } | null>(null);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!valid) return;
    fetch(`/api/token?mint=${mint}&wallet=${wallet}`)
      .then((r) => r.json())
      .then((r) => (r.error ? setError(r.error) : setRisk(r)))
      .catch(() => setError("Couldn't load this token."));
  }, [mint, wallet, valid]);

  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  const getQuote = useCallback(
    async (p: 25 | 50 | 100) => {
      setPct(p);
      setQuote(null);
      setError(null);
      setQuoting(true);
      try {
        const r = await (await fetch(`/api/exit-quote?mint=${mint}&wallet=${wallet}&pct=${p}`)).json();
        if (r.error) throw new Error(r.error);
        setQuote(r);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setQuoting(false);
      }
    },
    [mint, wallet],
  );

  const sell = async () => {
    if (!connected || !quote) return;
    setError(null);
    try {
      setBusy("sign");
      const signed = await signTransaction(connected, quote.transaction);
      setBusy("send");
      const r = await (
        await fetch("/api/execute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signedTransaction: signed, requestId: quote.requestId }) })
      ).json();
      if (!r.ok) throw new Error(r.error ?? "The sale didn't go through. Nothing was sold.");
      setDone({ signature: r.signature, received: r.receivedRaw ? Number(r.receivedRaw) / 1e6 : null });
    } catch (e) {
      const m = (e as Error).message || "";
      setError(/reject|cancel|denied|declined/i.test(m) ? "You cancelled in your wallet. Nothing was sold." : m);
    } finally {
      setBusy(null);
    }
  };

  const wrongWallet = connected && connected.address !== wallet;
  const expired = quote && now !== null ? now >= quote.expiresAt - 2 : false;

  if (!valid) {
    return (
      <>
        <SiteHeader />
        <main className="workspace">
          <ToolIntro tool="exit" title="Plan an exit" description="This exit link is incomplete. Scan a wallet and select a token to see a USDC quote.">
            <Link href="/" className="action">Scan a wallet →</Link>
          </ToolIntro>
        </main>
        <SiteFooter />
      </>
    );
  }

  return (
    <>
      <SiteHeader onConnected={setConnected} />
      <main className="workspace">
        <ToolIntro compact tool="exit" title="Exit to USDC"
          description="Compare a Jupiter quote with the market price. You review the cost and sign in your own wallet.">
          <Link href={`/?wallet=${wallet}`} className="back-link">← Back to {shortAddr(wallet)}</Link>
        </ToolIntro>
        <div className="exit-grid">
          <section className="exit-risk">
            <div className="flex items-center gap-3">
              {risk ? <TokenIcon image={risk.image} symbol={risk.symbol} size={40} /> : <span className="h-10 w-10 animate-pulse rounded-full bg-surface-2" />}
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-[24px] font-medium leading-[30px] tracking-[-0.02em] text-ink-strong">
                  {risk?.symbol ?? "Token"} {risk && <LevelBadge level={risk.level} />}
                </h2>
                <p className="text-[14px] text-ink-subtle">
                  {risk ? `You hold ${risk.balance.toLocaleString("en-US", { maximumFractionDigits: 4 })} (${usd(risk.valueUsd)}) · sell to USDC with Jupiter` : "Loading…"}
                </p>
              </div>
            </div>

            {risk && risk.signals.length > 0 && (
              <ul className="mt-5 space-y-2 rounded-lg border border-hairline p-4">
                {risk.signals.slice(0, 4).map((s) => (
                  <li key={s.id} className="flex gap-2.5 text-[14px]">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${LEVEL[s.severity].dot}`} aria-hidden />
                    <span>
                      <span className="font-medium text-ink-strong">{s.title}.</span> <span className="text-ink">{s.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {done ? (
            <section className="exit-panel text-center">
              <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-on-success">Sold</p>
              <p className="num mt-2 text-[32px] font-medium leading-9 tracking-[-0.025em] text-ink-strong">
                {done.received !== null ? `${done.received.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC` : "Done"}
              </p>
              <p className="mt-1 text-[14px] text-ink-subtle">is now in your wallet.</p>
              <a href={`https://solscan.io/tx/${done.signature}`} target="_blank" rel="noreferrer" className="mt-4 inline-block text-[14px] text-primary hover:underline">
                View on Solscan ↗
              </a>
            </section>
          ) : (
            <section className="exit-panel">
              <p className="text-[13px] font-medium text-ink-strong">How much do you want to sell?</p>
              <div className="mt-2 inline-flex rounded-control bg-surface-2 p-0.5" role="radiogroup" aria-label="Share to sell">
                {([25, 50, 100] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={pct === p && !!quote}
                    disabled={quoting || busy !== null}
                    onClick={() => getQuote(p)}
                    className={`h-8 rounded-md px-4 text-[13px] font-medium ${pct === p && quote ? "bg-canvas text-ink-strong shadow-ring" : "text-ink-subtle hover:text-ink-strong"}`}
                  >
                    {p === 100 ? "All" : `${p}%`}
                  </button>
                ))}
              </div>

              {quoting && (
                <p className="mt-4 flex items-center gap-2 text-[13px] text-ink">
                  <Spinner /> Getting the best price from Jupiter…
                </p>
              )}

              {!quote && !quoting && <p className="mt-4 text-[13px] text-ink-subtle">Pick an amount to see exactly what you&apos;d get.</p>}

              {quote && !quoting && (
                <div className="mt-5">
                  <dl className="num divide-y divide-hairline rounded-lg border border-hairline text-[14px]">
                    <Line k="You sell" v={`${quote.sellAmount.toLocaleString("en-US", { maximumFractionDigits: 4 })} ${quote.symbol}`} />
                    <Line k="Worth at market (CoinGecko)" v={usd(quote.marketUsd)} />
                    <Line k="You get" v={`${quote.outUsdc.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC`} strong />
                    <Line k="At least, after slippage" v={`${quote.minUsdc.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC`} />
                    {quote.costPct !== null && (
                      <Line
                        k="Cost of exiting vs market"
                        v={`${quote.costPct.toFixed(2)}% (${usd(quote.marketUsd - quote.outUsdc)})`}
                        tone={quote.costPct > 5 ? "danger" : quote.costPct > 2 ? "warning" : undefined}
                      />
                    )}
                  </dl>
                  {quote.sellTest && (
                    <p className={`mt-3 rounded-lg px-4 py-3 text-[13px] ${quote.sellTest.ok ? "bg-success-fill text-on-success" : "bg-danger-fill text-on-danger"}`}>
                      {quote.sellTest.ok ? (
                        <>
                          <b>Tested on Solana: this sale works.</b> We ran this exact transaction as a simulation (nothing was sent), and it went through.
                        </>
                      ) : (
                        <>
                          <b>Tested on Solana: this sale would fail.</b> {quote.sellTest.reason}
                        </>
                      )}
                    </p>
                  )}
                  {quote.costPct !== null && quote.costPct > 5 && pct > 25 && (
                    <p className="mt-3 rounded-lg bg-warning-fill px-4 py-3 text-[13px] text-on-warning">
                      Selling this much at once costs {quote.costPct.toFixed(1)}% because the pools are thin. Compare a smaller amount, or sell in parts a few
                      minutes apart.
                    </p>
                  )}

                  <div className="mt-4">
                    {!connected ? (
                      <div className="flex flex-col gap-2">
                        <ConnectButton primary onConnected={setConnected} label="Connect the wallet to sell" />
                        <p className="text-[12px] text-ink-subtle">
                          You sign the sale in your own wallet. Outpost never holds your funds. Or{" "}
                          <button
                            type="button"
                            className="text-primary hover:underline"
                            onClick={() => {
                              // /exit links are Solana Actions (see /actions.json): Blink-aware wallets unfurl this link wherever it's posted.
                              navigator.clipboard.writeText(`${window.location.origin}/exit?mint=${mint}`).then(() => setBlinkCopied(true), () => {});
                            }}
                          >
                            {blinkCopied ? "Blink link copied ✓" : "copy a Blink link to sell from any wallet ⚡"}
                          </button>
                          .
                        </p>
                      </div>
                    ) : wrongWallet ? (
                      <p className="rounded-lg bg-danger-fill px-4 py-3 text-[13px] text-on-danger">
                        You connected {shortAddr(connected.address)}, but this token is in {shortAddr(wallet)}. Connect that wallet to sell.
                      </p>
                    ) : expired ? (
                      <button onClick={() => getQuote(pct)} className="h-10 w-full rounded-control border border-hairline-strong bg-canvas text-[14px] font-medium text-ink-strong hover:bg-surface-2">
                        Price expired. Get a new one
                      </button>
                    ) : (
                      <button
                        onClick={sell}
                        disabled={busy !== null}
                        aria-busy={busy !== null}
                        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-primary text-[14px] font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
                      >
                        {busy && <Spinner />}
                        {busy === "sign" ? "Approve in your wallet…" : busy === "send" ? "Selling…" : `Sell for ${quote.outUsdc.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC`}
                      </button>
                    )}
                    {connected && !wrongWallet && !expired && now !== null && (
                      <p className="num mt-2 text-center text-[12px] text-ink-subtle">Price held for {Math.max(0, quote.expiresAt - 2 - now)}s</p>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <p className="mt-4 rounded-lg bg-danger-fill px-4 py-3 text-[13px] text-on-danger" role="alert">
                  {error}
                </p>
              )}
            </section>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function Line({ k, v, strong, tone }: { k: string; v: string; strong?: boolean; tone?: "danger" | "warning" }) {
  const color = tone === "danger" ? "text-on-danger" : tone === "warning" ? "text-on-warning" : strong ? "text-ink-strong" : "text-ink";
  return (
    <div className="flex min-h-10 items-center justify-between gap-4 px-4 py-2">
      <dt className="text-ink-subtle">{k}</dt>
      <dd className={`text-right ${strong ? "font-medium" : ""} ${color}`}>{v}</dd>
    </div>
  );
}
