"use client";
import { useState, useRef, useEffect } from "react";
import type { WalletScan } from "@/lib/types";
import { Stats } from "./lab";
import type { PriceCheck } from "@/lib/price-check";
import Link from "next/link";
import { usd } from "./ui";
type Result = PriceCheck | { error: string };
export function ExitIntelligence({ scan }: { scan: WalletScan }) {
  const [pct, select] = useState(100);
  const [results, set] = useState<Record<string, Result>>({});
  const [busy, loading] = useState(false);
  const [limit, budget] = useState(3);
  const [sizes, remember] = useState<Record<string, Record<number, number>>>(
    {},
  );
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const tokens = scan.tokens.filter((t) => t.balance > 0);
  async function quote() {
    const ctrl = new AbortController();
    active.current = ctrl;
    loading(true);
    set({});
    const queue = [...tokens];
    async function worker() {
      while (queue.length && !ctrl.signal.aborted) {
        const t = queue.shift()!;
        let result: Result;
        try {
          const res = await fetch(
            "/api/price-check?" +
              new URLSearchParams({
                input: t.mint,
                output: "USDC",
                amount: String(t.balance * (pct / 100)),
              }),
            { signal: ctrl.signal },
          );
          result = await res.json();
          if (!res.ok || "error" in result || !(result.output.quotedAmount > 0))
            result = {
              error:
                "error" in result && /no (swap )?route/i.test(result.error)
                  ? "No route"
                  : "Unavailable",
            };
        } catch {
          result = { error: "Unavailable" };
        }
        if (!ctrl.signal.aborted) {
          set((prev) => ({ ...prev, [t.mint]: result }));
          const gap = "error" in result ? null : result.gapPct;
          remember((prev) => {
            const checked = { ...prev[t.mint] };
            if (gap == null) delete checked[pct];
            else checked[pct] = gap;
            return { ...prev, [t.mint]: checked };
          });
        }
      }
    }
    await Promise.all([worker(), worker()]);
    if (!ctrl.signal.aborted) loading(false);
  }
  const quotes = Object.values(results).filter(
    (r): r is PriceCheck =>
      !("error" in r) && !!r.input.valueUsd && r.output.valueUsd != null,
  );
  const market = quotes.reduce((s, q) => s + q.input.valueUsd!, 0);
  const proceeds = quotes.reduce((s, q) => s + q.output.valueUsd!, 0);
  const within = quotes.filter((q) => q.gapPct != null && q.gapPct <= limit);
  return (
    <section id="exit-intelligence" className="panel">
      <div className="lab-row">
        <h2>Exit intelligence</h2>
        <button
          className="lab-btn"
          disabled={!tokens.length}
          onClick={() => {
            if (busy) {
              active.current?.abort();
              loading(false);
            } else void quote();
          }}
        >
          {busy
            ? "Stop checks"
            : Object.keys(results).length
              ? "Refresh quotes"
              : "Check live exits ↗"}
        </button>
      </div>
      <p>
        How much could you recover in USDC? Compare independent Jupiter quotes
        against CoinGecko prices for your scanned holdings. No signature
        required.
      </p>
      <div className="segments">
        {[10, 25, 50, 75, 100].map((n) => (
          <button
            key={n}
            disabled={busy}
            aria-pressed={n === pct}
            onClick={() => {
              if (n !== pct) {
                select(n);
                set({});
              }
            }}
          >
            {n}%
          </button>
        ))}
      </div>
      {(busy || Object.keys(results).length > 0) && (
        <>
          <Stats
            items={[
              ["Market value", market ? usd(market) : "—"],
              ["Est. proceeds", market ? usd(proceeds) : "—"],
              ["Est. cost", market ? usd(market - proceeds) : "—"],
              [
                "Recoverable",
                market ? ((100 * proceeds) / market).toFixed(1) + "%" : "—",
              ],
            ]}
          />
          <p role="status">
            Totals cover {quotes.length} of {tokens.length} positions at {pct}%
            size. Unpriced, failed and pending quotes are excluded. Network fees
            and execution slippage may reduce proceeds.
          </p>
          <label>
            Cost limit · {limit}% · {within.length} within limit
            <input
              type="range"
              min="1"
              max="20"
              value={limit}
              onChange={(e) => budget(+e.target.value)}
            />
          </label>
          <p>
            Check several sizes to compare the largest tested share within your
            limit. Earlier quotes are indicative and may expire.
          </p>
          <div className="scroll-data">
            <table>
              <thead>
                <tr>
                  {[
                    "Token",
                    "Market",
                    "USDC out",
                    "Cost",
                    "Max tested",
                    "Liquidity",
                    "Quoted",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tokens.map((t) => {
                  const q = results[t.mint];
                  const maximum = Math.max(
                    0,
                    ...Object.entries(sizes[t.mint] ?? {})
                      .filter(([, g]) => g <= limit)
                      .map(([size]) => Number(size)),
                  );
                  return (
                    <tr key={t.mint}>
                      <td>
                        <Link href={"/token?mint=" + t.mint}>{t.symbol} ↗</Link>
                      </td>
                      {!q || "error" in q ? (
                        <td colSpan={6}>
                          {q?.error ?? (busy ? "Checking…" : "Skipped")}
                        </td>
                      ) : (
                        <>
                          <td>
                            {q.input.valueUsd == null
                              ? "—"
                              : usd(q.input.valueUsd)}
                          </td>
                          <td>
                            {q.output.quotedAmount.toLocaleString("en-US", {
                              maximumFractionDigits: 6,
                            })}
                          </td>
                          <td
                            style={{
                              color:
                                (q.gapPct ?? 0) > limit ? "#bc4210" : undefined,
                            }}
                          >
                            {q.gapPct == null ? "—" : q.gapPct.toFixed(2) + "%"}
                          </td>
                          <td>{maximum ? maximum + "%" : "—"}</td>
                          <td>
                            {t.facts.liquidityUsd == null
                              ? "—"
                              : usd(t.facts.liquidityUsd)}
                          </td>
                          <td>
                            {new Date(q.checkedAt).toLocaleTimeString()} ·{" "}
                            <Link
                              href={`/exit?mint=${t.mint}&wallet=${scan.wallet}`}
                            >
                              Plan exit →
                            </Link>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
