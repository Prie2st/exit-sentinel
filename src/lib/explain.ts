// "What happened": explains a move from the actual trades behind it. Pulls the
// main pool's recent trades from CoinGecko, adds up who sold, and names the
// sellers when we know them (the token's creator, or one of its top holders).
// Every claim links to its transaction; nothing is inferred beyond the data.

import "server-only";
import { poolTrades, type PoolTrade } from "./coingecko";
import type { TokenRisk } from "./types";

const usd = (n: number) => (n >= 1000 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(0)}`);
const short = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);

export type Explanation = {
  windowHours: number;
  soldUsd: number;
  boughtUsd: number;
  sellers: number;
  buyers: number;
  top: { wallet: string; who: string | null; soldUsd: number; txs: string[] }[];
};

/** Who sold over the last `hours` on the token's main pool. Null when there is no pool or no data. */
export async function explainMove(t: TokenRisk, hours = 2): Promise<Explanation | null> {
  const pool = t.facts.mainPool?.address;
  if (!pool) return null;
  const trades: PoolTrade[] = await poolTrades(pool, t.mint, 20);
  const since = Date.now() - hours * 3600_000;
  const recent = trades.filter((x) => Date.parse(x.at) >= since);
  if (!recent.length) return null;

  const bySeller = new Map<string, { soldUsd: number; txs: string[] }>();
  const buyers = new Set<string>();
  let soldUsd = 0;
  let boughtUsd = 0;
  for (const x of recent) {
    if (x.sold) {
      soldUsd += x.volumeUsd;
      const s = bySeller.get(x.from) ?? { soldUsd: 0, txs: [] };
      s.soldUsd += x.volumeUsd;
      s.txs.push(x.tx);
      bySeller.set(x.from, s);
    } else {
      boughtUsd += x.volumeUsd;
      buyers.add(x.from);
    }
  }
  const holders = new Map((t.facts.topHolders ?? []).map((h, i) => [h.address, `top holder #${i + 1}, ${h.pct.toFixed(1)}% of supply`]));
  const top = [...bySeller.entries()]
    .sort((a, b) => b[1].soldUsd - a[1].soldUsd)
    .slice(0, 3)
    .map(([wallet, s]) => ({ wallet, who: wallet === t.facts.creator ? "the creator" : holders.get(wallet) ?? null, soldUsd: s.soldUsd, txs: s.txs.slice(0, 2) }));
  return { windowHours: hours, soldUsd, boughtUsd, sellers: bySeller.size, buyers: buyers.size, top };
}

/** Telegram HTML lines for an explanation. */
export function explanationLines(e: Explanation): string[] {
  const net = e.soldUsd - e.boughtUsd;
  const lines = [
    `🔍 <b>What happened</b> (main pool, last ${e.windowHours}h, trades over $20): ${e.sellers} wallets sold ${usd(e.soldUsd)}, ${e.buyers} bought ${usd(e.boughtUsd)}` +
      (net > 0 ? `, so ${usd(net)} more left than came in.` : "."),
  ];
  for (const s of e.top) {
    if (s.soldUsd < 50) continue;
    const label = s.who ? `<b>${s.who}</b> (<code>${short(s.wallet)}</code>)` : `<code>${short(s.wallet)}</code>`;
    const links = s.txs.map((tx, i) => `<a href="https://solscan.io/tx/${tx}">tx${s.txs.length > 1 ? i + 1 : ""}</a>`).join(" ");
    lines.push(`   • ${label} sold ${usd(s.soldUsd)} · ${links}`);
  }
  return lines;
}

/** One-line plain text version for the web page. */
export function explanationText(e: Explanation): string {
  const named = e.top.filter((s) => s.who && s.soldUsd >= 50).map((s) => `${s.who} sold ${usd(s.soldUsd)}`);
  return `On its main pool in the last ${e.windowHours}h, ${e.sellers} wallets sold ${usd(e.soldUsd)} and ${e.buyers} bought ${usd(e.boughtUsd)}${named.length ? `; ${named.join(", ")}` : ""}.`;
}
