// "Check before you buy": everything CoinGecko knows about a token, in one
// profile: what it is, its market, its history since launch (age, peak, how far
// it has fallen), who holds it, who made money on it, plus the full risk scan.
// Every number comes from a CoinGecko endpoint or a Solana read; nothing is guessed.

import "server-only";
import { coinListing, tokenData, tokenDailyCandles, tokenInfoFull, tokenPools, topTraders, type CoinListing } from "./coingecko";
import { scanToken } from "./risk";
import { order } from "./jupiter";
import { alreadyRan, maxFromQuotes } from "./sizing";
import type { TokenRisk } from "./types";

async function settle<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

export type TokenProfile = {
  mint: string;
  name: string;
  symbol: string;
  image: string | null;
  about: {
    description: string | null;
    categories: string[];
    websites: string[];
    twitter: string | null;
    telegram: string | null;
    discord: string | null;
    gtScore: number | null; // GeckoTerminal trust score, 0–100
    gtScoreParts: Record<string, number> | null;
    gtVerified: boolean;
    coingeckoId: string | null;
    marketCapRank: number | null;
    watchlists: number | null;
  };
  market: { priceUsd: number | null; marketCapUsd: number | null; fdvUsd: number | null; volume24hUsd: number | null; liquidityUsd: number | null; pools: number; maxPositionUsd: number | null; maxPositionCapped: boolean };
  history: {
    firstSeen: string | null; // oldest pool's creation time
    ageDays: number | null;
    launchpad: { graduated: boolean; graduatedAt: string | null; progressPct: number | null } | null;
    peak: { priceUsd: number; date: string; source: "coingecko" | "daily candles" } | null;
    fromPeakPct: number | null; // negative = below the peak
    low: { priceUsd: number; date: string } | null;
    change: { d1: number | null; d7: number | null; d30: number | null };
    daily: { t: number; close: number; volume: number }[]; // oldest first, for the chart
    biggestDay: { date: string; changePct: number } | null; // the largest one-day fall
    ran: { firstPrice: number; date: string; multiple: number } | null; // price now vs its first trade
  };
  holders: { count: number | null; top10Pct: number | null; next10Pct: number | null; next20Pct: number | null; restPct: number | null; change24hPct: number | null; change7dPct: number | null };
  traders: { address: string; profitUsd: number; buys: number; sells: number; isCreator: boolean }[];
  topTradersProfitUsd: number | null;
  risk: TokenRisk;
  checkedAt: string;
};

const num = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? null : Number(v));
const iso = (t: number) => new Date(t * 1000).toISOString();

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SIZES = [100, 1000, 5000, 25000];

/**
 * Suggested max position from live Jupiter sell quotes (no wallet needed): the
 * largest sale whose extra cost beyond normal pool fees stays within 2%.
 * Stops quoting once a size costs too much.
 */
async function measureMaxPosition(mint: string, priceUsd: number | null, decimals: number | null) {
  if (!priceUsd || decimals === null || mint === USDC) return null;
  const quotes: { usd: number; outPerUsd: number }[] = [];
  for (const usd of SIZES) {
    const raw = BigInt(Math.floor((usd / priceUsd) * 10 ** decimals));
    if (raw <= BigInt(0)) break;
    const o = await order({ inputMint: mint, outputMint: USDC, amount: raw.toString() }).catch(() => null);
    if (!o?.outAmount) break;
    quotes.push({ usd, outPerUsd: Number(o.outAmount) / 1e6 / usd });
    const r = maxFromQuotes(quotes);
    if (r && !r.capped) break; // found the limit
  }
  return maxFromQuotes(quotes);
}

export async function tokenProfile(mint: string): Promise<TokenProfile> {
  const [risk, data, info, candles, traders, pools] = await Promise.all([
    scanToken(mint),
    settle(tokenData(mint)),
    settle(tokenInfoFull(mint)),
    settle(tokenDailyCandles(mint, 365)),
    settle(topTraders(mint, 10)),
    settle(tokenPools(mint)),
  ]);
  const coinId = data?.coingecko_coin_id ?? null;
  const [listing, sizing] = await Promise.all([
    coinId ? settle(coinListing(coinId)) : Promise.resolve(null as CoinListing | null),
    settle(measureMaxPosition(mint, num(data?.price_usd), data?.decimals ?? null)),
  ]);

  // Price history from daily candles (newest first from the API).
  const days = (candles ?? []).slice().sort((a, b) => a[0] - b[0]);
  const daily = days.map((c) => ({ t: c[0], close: c[4], volume: c[5] }));
  const last = days.at(-1);
  const closeAgo = (n: number) => (days.length > n ? days[days.length - 1 - n][4] : null);
  const pct = (from: number | null, to: number | null | undefined) => (from && to ? ((to - from) / from) * 100 : null);

  let peak: TokenProfile["history"]["peak"] = null;
  let low: TokenProfile["history"]["low"] = null;
  if (listing?.ath) peak = { priceUsd: listing.ath, date: listing.athDate ?? "", source: "coingecko" };
  else if (days.length) {
    const top = days.reduce((a, b) => (b[2] > a[2] ? b : a));
    peak = { priceUsd: top[2], date: iso(top[0]), source: "daily candles" };
  }
  if (listing?.atl) low = { priceUsd: listing.atl, date: listing.atlDate ?? "" };
  else if (days.length) {
    const bottom = days.reduce((a, b) => (b[3] < a[3] ? b : a));
    low = { priceUsd: bottom[3], date: iso(bottom[0]) };
  }
  const priceNow = num(data?.price_usd) ?? last?.[4] ?? null;
  const fromPeakPct = listing?.athChangePct ?? (peak && priceNow ? ((priceNow - peak.priceUsd) / peak.priceUsd) * 100 : null);

  let biggestDay: TokenProfile["history"]["biggestDay"] = null;
  for (let i = 1; i < days.length; i++) {
    const ch = pct(days[i - 1][4], days[i][4]);
    if (ch !== null && (!biggestDay || ch < biggestDay.changePct)) biggestDay = { date: iso(days[i][0]), changePct: ch };
  }
  if (biggestDay && biggestDay.changePct > -15) biggestDay = null; // only worth showing if it was a real crash

  const created = (pools ?? []).map((p) => p.createdAt).filter((x): x is string => !!x).sort()[0] ?? null;
  const firstSeen = created ?? (days[0] ? iso(days[0][0]) : null);
  const lp = data?.launchpad_details ?? info?.launchpad_details ?? null;
  const dist = info?.holders?.distribution_percentage ?? null;
  const creator = risk.facts.creator;
  const traderRows = (traders ?? []).map((t) => ({ address: t.address, profitUsd: t.realizedPnlUsd, buys: t.buys, sells: t.sells, isCreator: !!creator && t.address === creator }));

  return {
    mint,
    name: data?.name ?? risk.name,
    symbol: data?.symbol ?? risk.symbol,
    image: data?.image_url && data.image_url !== "missing.png" ? data.image_url : risk.image,
    about: {
      description: info?.description?.trim() ? info.description.trim().slice(0, 600) : null,
      categories: [...new Set([...(listing?.categories ?? []), ...(info?.categories ?? [])])].slice(0, 6),
      websites: [...new Set([...(info?.websites ?? []), ...(listing?.homepage ? [listing.homepage] : [])].map((w) => w.trim().replace(/\/+$/, "")))].filter((w) => /^https?:\/\//.test(w)).slice(0, 3),
      twitter: info?.twitter_handle ?? null,
      telegram: info?.telegram_handle ?? null,
      discord: info?.discord_url ?? null,
      gtScore: info?.gt_score ?? null,
      gtScoreParts: info?.gt_score_details ?? null,
      gtVerified: !!info?.gt_verified,
      coingeckoId: coinId,
      marketCapRank: listing?.marketCapRank ?? null,
      watchlists: listing?.watchlists ?? null,
    },
    market: {
      priceUsd: priceNow,
      marketCapUsd: num(data?.market_cap_usd),
      fdvUsd: num(data?.fdv_usd),
      volume24hUsd: num(data?.volume_usd?.h24),
      liquidityUsd: num(data?.total_reserve_in_usd) ?? risk.facts.liquidityUsd,
      pools: pools?.length ?? 0,
      maxPositionUsd: sizing?.maxUsd ?? null,
      maxPositionCapped: !!sizing?.capped,
    },
    history: {
      firstSeen,
      ageDays: firstSeen ? Math.max(0, (Date.now() - Date.parse(firstSeen)) / 86400_000) : null,
      launchpad: lp ? { graduated: !!lp.completed, graduatedAt: lp.completed_at ?? null, progressPct: lp.graduation_percentage ?? null } : null,
      peak,
      fromPeakPct,
      low,
      change: { d1: risk.facts.priceChange?.h24 ?? pct(closeAgo(1), priceNow), d7: listing?.change7d ?? pct(closeAgo(7), priceNow), d30: listing?.change30d ?? pct(closeAgo(30), priceNow) },
      daily: daily.slice(-180),
      biggestDay,
      ran: alreadyRan(days, firstSeen, priceNow),
    },
    holders: {
      count: risk.facts.holders ?? info?.holders?.count ?? null,
      top10Pct: num(dist?.top_10),
      next10Pct: num(dist?.["11_20"]),
      next20Pct: num(dist?.["21_40"]),
      restPct: num(dist?.rest),
      change24hPct: risk.facts.holdersChange24hPct,
      change7dPct: risk.facts.holdersChange7dPct,
    },
    traders: traderRows.slice(0, 5),
    topTradersProfitUsd: traderRows.length ? traderRows.reduce((s, t) => s + Math.max(0, t.profitUsd), 0) : null,
    risk,
    checkedAt: new Date().toISOString(),
  };
}
