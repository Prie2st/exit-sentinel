// Price check for agent trades: before a bot or AI agent swaps on Solana, compare
// the live Jupiter quote with CoinGecko's on-chain market price for both tokens,
// and answer allow / warn / block with the reason and the sources.

import "server-only";
import { cg, tokenInfo, tokenPrices } from "./coingecko";
import { order } from "./jupiter";

/** USD prices: CoinGecko's on-chain DEX price first, then its aggregated price for anything missing
 * (stablecoins like USDC are a quote token on most pools, so they often have no on-chain price). */
async function marketPrices(mints: string[]): Promise<Record<string, { usd: number; source: "onchain" | "aggregated" }>> {
  const out: Record<string, { usd: number; source: "onchain" | "aggregated" }> = {};
  const onchain = await tokenPrices(mints).catch(() => ({}) as Record<string, number>);
  for (const [m, v] of Object.entries(onchain)) out[m] = { usd: v, source: "onchain" };
  const missing = mints.filter((m) => !out[m]);
  if (missing.length) {
    const agg = await cg<Record<string, { usd?: number }>>("/simple/token_price/solana", { contract_addresses: missing.join(","), vs_currencies: "usd" }).catch(() => ({}) as Record<string, { usd?: number }>);
    for (const m of missing) {
      const v = agg[m]?.usd ?? agg[m.toLowerCase()]?.usd;
      if (v && v > 0) out[m] = { usd: v, source: "aggregated" };
    }
  }
  return out;
}

export const ALIASES: Record<string, string> = {
  SOL: "So11111111111111111111111111111111111111112",
  WSOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
};
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** A mint address, or SOL / USDC / USDT. Null when it's neither. */
export function resolveMint(s: string): string | null {
  const t = s.trim();
  return ALIASES[t.toUpperCase()] ?? (BASE58.test(t) ? t : null);
}

export type Decision = "allow" | "warn" | "block";
export type PriceCheck = {
  decision: Decision;
  reason: string;
  gapPct: number | null; // how much worse than market the quote is (negative = better than market)
  input: { mint: string; symbol: string; amount: number; marketPriceUsd: number | null; priceSource: "onchain" | "aggregated" | null; valueUsd: number | null };
  output: { mint: string; symbol: string; quotedAmount: number; marketPriceUsd: number | null; priceSource: "onchain" | "aggregated" | null; valueUsd: number | null };
  jupiter: { priceImpactPct: number | null; router: string | null };
  thresholds: { warnPct: number; blockPct: number };
  sources: { label: string; href: string }[];
  checkedAt: string;
};

/** The allow / warn / block rule on its own, so it can be tested without network calls. */
export function decide(gapPct: number | null, warnPct: number, blockPct: number): { decision: Decision; reason: string } {
  if (gapPct === null) return { decision: "warn", reason: "CoinGecko has no market price for one of the tokens, so the quote can't be checked. Trade only if you trust the route." };
  if (gapPct > blockPct) return { decision: "block", reason: `The quote is ${gapPct.toFixed(2)}% worse than CoinGecko's market price (limit ${blockPct}%). Thin liquidity or a bad route: don't trade at this size.` };
  if (gapPct > warnPct) return { decision: "warn", reason: `The quote is ${gapPct.toFixed(2)}% worse than market (warning above ${warnPct}%). Consider a smaller size or splitting the trade.` };
  if (gapPct < -blockPct) return { decision: "warn", reason: `The quote is ${Math.abs(gapPct).toFixed(2)}% better than market, which is unusual: the market price may be stale. Double-check before trading.` };
  return { decision: "allow", reason: `The quote is within ${warnPct}% of CoinGecko's market price (${gapPct >= 0 ? `${gapPct.toFixed(2)}% worse` : `${Math.abs(gapPct).toFixed(2)}% better`}).` };
}

export async function priceCheck(p: { input: string; output: string; amount: number; warnPct?: number; blockPct?: number }): Promise<PriceCheck> {
  const inputMint = resolveMint(p.input);
  const outputMint = resolveMint(p.output);
  if (!inputMint || !outputMint) throw new Error("Give each token as a Solana mint address, or SOL / USDC / USDT.");
  if (inputMint === outputMint) throw new Error("Input and output are the same token.");
  if (!(p.amount > 0)) throw new Error("Amount must be a positive number of input tokens.");
  const warnPct = p.warnPct ?? 1;
  const blockPct = Math.max(p.blockPct ?? 3, warnPct);

  const [inInfo, outInfo, prices] = await Promise.all([tokenInfo(inputMint), tokenInfo(outputMint), marketPrices([inputMint, outputMint])]);
  const inDec = inInfo.decimals ?? (inputMint === ALIASES.SOL ? 9 : 6);
  const outDec = outInfo.decimals ?? (outputMint === ALIASES.SOL ? 9 : 6);
  const raw = BigInt(Math.floor(p.amount * 10 ** inDec));
  if (raw <= BigInt(0)) throw new Error("Amount is too small.");
  const q = await order({ inputMint, outputMint, amount: raw.toString() });
  const quoted = Number(q.outAmount) / 10 ** outDec;

  const pin = prices[inputMint]?.usd ?? null;
  const pout = prices[outputMint]?.usd ?? null;
  const inUsd = pin !== null ? p.amount * pin : null;
  const outUsd = pout !== null ? quoted * pout : null;
  const gapPct = inUsd && outUsd !== null ? ((inUsd - outUsd) / inUsd) * 100 : null;
  const { decision, reason } = decide(gapPct, warnPct, blockPct);
  const cgPrice = `https://www.geckoterminal.com/solana/tokens/`;
  return {
    decision,
    reason,
    gapPct: gapPct === null ? null : Math.round(gapPct * 100) / 100,
    input: { mint: inputMint, symbol: inInfo.symbol, amount: p.amount, marketPriceUsd: pin, priceSource: prices[inputMint]?.source ?? null, valueUsd: inUsd },
    output: { mint: outputMint, symbol: outInfo.symbol, quotedAmount: quoted, marketPriceUsd: pout, priceSource: prices[outputMint]?.source ?? null, valueUsd: outUsd },
    jupiter: { priceImpactPct: q.priceImpactPct !== undefined ? Number(q.priceImpactPct) : null, router: q.router ?? null },
    thresholds: { warnPct, blockPct },
    sources: [
      { label: `CoinGecko market price: ${inInfo.symbol}`, href: cgPrice + inputMint },
      { label: `CoinGecko market price: ${outInfo.symbol}`, href: cgPrice + outputMint },
      { label: "Jupiter quote (Swap API /order)", href: "https://dev.jup.ag/docs/swap" },
    ],
    checkedAt: new Date().toISOString(),
  };
}
