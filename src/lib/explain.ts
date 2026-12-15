// "What happened": explains a move from the actual trades behind it. Pulls the
// main pool's recent trades from CoinGecko, adds up who sold, and names the
// sellers when we know them (the token's creator, or one of its top holders).
// Every claim links to its transaction; nothing is inferred beyond the data.

import "server-only";
import { marketMood, poolTrades, tokenCategory, tokenPools, type CategoryMove, type MarketMood, type PoolTrade } from "./coingecko";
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
  token24h: number | null; // the token's own 24h change on its main pool
  market: MarketMood | null; // SOL and the whole crypto market over the same 24h
  category?: CategoryMove | null; // the token's own CoinGecko category over 24h (e.g. "Solana Meme")
  newPools?: { address: string; name: string; dex: string; ageHours: number; reserveUsd: number }[]; // pools opened in the last 24h
};

/** Is the token moving with the market, or on its own? Null when we can't tell. */
export function marketVerdict(token24h: number | null, market: MarketMood | null): "with-market" | "own" | null {
  if (token24h === null || !market) return null;
  const ref = market.solChange24h ?? market.marketChange24h;
  if (ref === null) return null;
  return Math.abs(token24h - ref) <= 5 ? "with-market" : "own";
}

/** Who sold over the last `hours` on the token's main pool. Null when there is no pool or no data. */
export async function explainMove(t: TokenRisk, hours = 2): Promise<Explanation | null> {
  const pool = t.facts.mainPool?.address;
  if (!pool) return null;
  const [trades, market, category, pools] = await Promise.all([
    poolTrades(pool, t.mint, 20),
    marketMood().catch(() => null),
    tokenCategory(t.mint).catch(() => null),
    tokenPools(t.mint).catch(() => []),
  ]);
  const newPools = pools
    // Only pools where this token is the one being traded ("FIONA / SOL", not "OTHER / FIONA"), with real money in them.
    .filter((p) => p.createdAt && Date.now() - Date.parse(p.createdAt) < 24 * 3600_000 && p.reserveUsd >= 5000 && p.name.toUpperCase().startsWith(`${t.symbol.toUpperCase()} /`))
    .map((p) => ({ address: p.address, name: p.name, dex: p.dex, ageHours: (Date.now() - Date.parse(p.createdAt!)) / 3600_000, reserveUsd: p.reserveUsd }))
    .slice(0, 3);
  const since = Date.now() - hours * 3600_000;
  const recent = trades.filter((x) => Date.parse(x.at) >= since);
  if (!recent.length) return null; // note: market context alone isn't worth a message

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
  return { windowHours: hours, soldUsd, boughtUsd, sellers: bySeller.size, buyers: buyers.size, top, token24h: t.facts.priceChange?.h24 ?? null, market, category, newPools };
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
  const ml = marketLine(e);
  if (ml) lines.push(ml);
  if (e.category?.change24hPct !== null && e.category?.change24hPct !== undefined)
    lines.push(`🏷 <b>Its category</b> (${e.category.name}, CoinGecko): ${sp(e.category.change24hPct)} in 24h.`);
  for (const p of e.newPools ?? [])
    lines.push(`🆕 <b>New pool</b>: ${p.name} on ${p.dex || "a DEX"}, opened ${p.ageHours < 1 ? "under an hour" : `${Math.round(p.ageHours)}h`} ago with ${usd(p.reserveUsd)} liquidity · <a href="https://www.geckoterminal.com/solana/pools/${p.address}">pool</a>`);
  return lines;
}

const sp = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;

/** "🌍 Market: SOL −2.1%, all crypto −1.4% (24h). This token −35%: it's this token, not the market." */
export function marketLine(e: Pick<Explanation, "token24h" | "market">): string | null {
  const v = marketVerdict(e.token24h, e.market);
  if (!v || !e.market || e.token24h === null) return null;
  const parts = [e.market.solChange24h !== null ? `SOL ${sp(e.market.solChange24h)}` : "", e.market.marketChange24h !== null ? `all crypto ${sp(e.market.marketChange24h)}` : ""].filter(Boolean);
  return `🌍 <b>Market</b> (24h): ${parts.join(", ")}. This token ${sp(e.token24h)}: ${v === "own" ? "the move is this token's own, not the market's." : "it's moving with the market."}`;
}

/** One-line plain text version for the web page. */
export function explanationText(e: Explanation): string {
  const named = e.top.filter((s) => s.who && s.soldUsd >= 50).map((s) => `${s.who} sold ${usd(s.soldUsd)}`);
  return `On its main pool in the last ${e.windowHours}h, ${e.sellers} wallets sold ${usd(e.soldUsd)} and ${e.buyers} bought ${usd(e.boughtUsd)}${named.length ? `; ${named.join(", ")}` : ""}.`;
}
