// CoinGecko API client (server only). Rate-limited, with timeouts and retries,
// so one slow or dropped request never stalls a scan.

import "server-only";

const BASE = "https://pro-api.coingecko.com/api/v3";
export const NET = "solana";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const MAX_PER_SECOND = 8; // Analyst plan: 500/min
let windowStart = 0;
let used = 0;
async function throttle() {
  for (;;) {
    const now = Date.now();
    if (now - windowStart >= 1000) {
      windowStart = now;
      used = 0;
    }
    if (used < MAX_PER_SECOND) {
      used++;
      return;
    }
    await new Promise((r) => setTimeout(r, 1000 - (now - windowStart) + 5));
  }
}

export async function cg<T>(path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new ApiError(500, "COINGECKO_API_KEY is not set on the server.");
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    await throttle();
    let res: Response;
    try {
      res = await fetch(url, { headers: { "x-cg-pro-api-key": key, accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    } catch (err) {
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 700 * 2 ** attempt));
        continue;
      }
      throw new ApiError(503, `CoinGecko could not be reached (${err instanceof Error ? err.message : "network error"}).`);
    }
    if (res.ok) return (await res.json()) as T;
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 700 * 2 ** attempt));
      continue;
    }
    let msg = `CoinGecko API error ${res.status}`;
    try {
      const b = await res.json();
      msg = b?.status?.error_message ?? b?.error ?? msg;
    } catch {}
    throw new ApiError(res.status, msg);
  }
}

// ---------- Typed helpers ----------

export type BalanceRow = {
  address: string;
  token_type: string;
  name: string;
  symbol: string;
  decimals: number;
  balance: string;
  price_usd: string | null;
  value_usd: string | null;
  total_reserve_in_usd: string | null;
};

export async function walletBalances(wallet: string): Promise<BalanceRow[]> {
  const r = await cg<{ data: { attributes: { balances: BalanceRow[] } } }>(`/onchain/wallets/${wallet}/balances`, {
    networks: NET,
    per_page: 100,
    value_usd_min: 0.5,
  });
  return r.data?.attributes?.balances ?? [];
}

export type TokenInfo = {
  address: string;
  symbol: string;
  decimals?: number;
  coingecko_coin_id?: string | null;
  categories?: string[];
  gt_category_ids?: string[];
  name: string;
  image_url: string | null;
  developer_address: string | null;
  developer_holding_percentage: string | null;
  mint_authority: string | null;
  freeze_authority: string | null;
  is_honeypot: string | null;
  gt_score: number | null;
  holders: { count: number | null; distribution_percentage: { top_10: string | null } | null } | null;
};

export async function tokenInfo(mint: string): Promise<TokenInfo> {
  const r = await cg<{ data: { attributes: TokenInfo } }>(`/onchain/networks/${NET}/tokens/${mint}/info`);
  return r.data.attributes;
}

export type PoolRow = {
  address: string;
  name: string;
  dex: string;
  reserveUsd: number;
  createdAt: string | null;
  priceChange: { h1: number; h6: number; h24: number };
  tx: { h1: { buys: number; sells: number; buyers: number; sellers: number }; h24: { buys: number; sells: number; buyers: number; sellers: number } };
  volume: { h1: number; h24: number };
};

export type RawPool = {
  attributes: {
    address: string;
    name: string;
    reserve_in_usd: string | null;
    pool_created_at: string | null;
    price_change_percentage: Record<string, string | null>;
    transactions: Record<string, { buys: number; sells: number; buyers: number; sellers: number }>;
    volume_usd: Record<string, string | null>;
    locked_liquidity_percentage?: string | null;
  };
  relationships?: { dex?: { data?: { id?: string } } };
};

export const toPool = (p: RawPool): PoolRow => {
  const a = p.attributes;
  const n = (v: string | null | undefined) => (v ? Number(v) : 0);
  const tx = (k: string) => a.transactions?.[k] ?? { buys: 0, sells: 0, buyers: 0, sellers: 0 };
  return {
    address: a.address,
    name: a.name,
    dex: p.relationships?.dex?.data?.id ?? "",
    reserveUsd: n(a.reserve_in_usd),
    createdAt: a.pool_created_at,
    priceChange: { h1: n(a.price_change_percentage?.h1), h6: n(a.price_change_percentage?.h6), h24: n(a.price_change_percentage?.h24) },
    tx: { h1: tx("h1"), h24: tx("h24") },
    volume: { h1: n(a.volume_usd?.h1), h24: n(a.volume_usd?.h24) },
  };
};

/** A token's pools, busiest first (by 24h volume). */
export async function tokenPools(mint: string): Promise<PoolRow[]> {
  const r = await cg<{ data: RawPool[] }>(`/onchain/networks/${NET}/tokens/${mint}/pools`, { page: 1 });
  return (r.data ?? []).map(toPool).sort((a, b) => b.volume.h24 - a.volume.h24);
}

export async function lockedLiquidityPct(pool: string): Promise<number | null> {
  const r = await cg<{ data: RawPool }>(`/onchain/networks/${NET}/pools/${pool}`);
  const v = r.data?.attributes?.locked_liquidity_percentage;
  return v === null || v === undefined ? null : Number(v);
}

export type Holder = { address: string; label: string | null; percentage: number; valueUsd: number };

export async function topHolders(mint: string, n = 10): Promise<Holder[]> {
  const r = await cg<{ data: { attributes: { holders: { address: string; label: string | null; percentage: string; value: string }[] } } }>(
    `/onchain/networks/${NET}/tokens/${mint}/top_holders`,
    { holders: n },
  );
  return (r.data?.attributes?.holders ?? []).map((h) => ({ address: h.address, label: h.label, percentage: Number(h.percentage), valueUsd: Number(h.value) }));
}

/** Holder count history: [iso time, count][] for the last `days`. */
export async function holdersChart(mint: string, days = 7): Promise<[string, number][]> {
  const r = await cg<{ data: { attributes: { token_holders_list: [string, number][] } } }>(`/onchain/networks/${NET}/tokens/${mint}/holders_chart`, { days });
  return r.data?.attributes?.token_holders_list ?? [];
}

export type TradeLeg = {
  tx_hash: string;
  block_timestamp: string;
  kind: "buy" | "sell";
  from_token_address: string;
  to_token_address: string;
  from_token_amount: string;
  to_token_amount: string;
  volume_in_usd: string;
};

/** A wallet's trades in one token over the last `hours` (max 30 days). */
export async function walletTradesInToken(wallet: string, mint: string, hours: number): Promise<TradeLeg[]> {
  const to = Math.floor(Date.now() / 1000) - 30;
  const from = to - Math.min(hours * 3600, 30 * 86400 - 60);
  const r = await cg<{ data: { attributes: TradeLeg }[] }>(`/onchain/networks/${NET}/wallets/${wallet}/trades`, { token: mint, from, to, per_page: 100 });
  return (r.data ?? []).map((d) => d.attributes);
}

/** USD prices for up to 30 Solana mints at once (missing = CoinGecko has no price). */
export async function tokenPrices(mints: string[]): Promise<Record<string, number>> {
  if (!mints.length) return {};
  const r = await cg<{ data: { attributes: { token_prices: Record<string, string | null> } } }>(
    `/onchain/simple/networks/${NET}/token_price/${mints.slice(0, 30).join(",")}`,
  );
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.data?.attributes?.token_prices ?? {})) if (v && Number(v) > 0) out[k] = Number(v);
  return out;
}

export type PoolTrade = { at: string; tx: string; from: string; sold: boolean; volumeUsd: number };

/** A pool's recent trades (last 24h, up to 300), optionally only those above `minUsd`. `sold` = the token was sold. */
export async function poolTrades(pool: string, mint: string, minUsd = 0): Promise<PoolTrade[]> {
  type Raw = { attributes: { block_timestamp: string; tx_hash: string; tx_from_address: string; from_token_address: string; volume_in_usd: string; is_anomalous?: boolean } };
  const r = await cg<{ data: Raw[] }>(`/onchain/networks/${NET}/pools/${pool}/trades`, minUsd > 0 ? { trade_volume_in_usd_greater_than: minUsd } : {});
  return (r.data ?? [])
    .filter((t) => !t.attributes.is_anomalous)
    .map((t) => ({
      at: t.attributes.block_timestamp,
      tx: t.attributes.tx_hash,
      from: t.attributes.tx_from_address,
      sold: t.attributes.from_token_address === mint,
      volumeUsd: Number(t.attributes.volume_in_usd),
    }));
}

// ---- Token profile ("check before you buy") ----

export type TokenData = {
  name: string;
  decimals: number | null;
  symbol: string;
  image_url: string | null;
  coingecko_coin_id: string | null;
  price_usd: string | null;
  fdv_usd: string | null;
  market_cap_usd: string | null;
  total_reserve_in_usd: string | null;
  volume_usd: { h24: string | null };
  launchpad_details?: { graduation_percentage: number | null; completed: boolean; completed_at: string | null; migrated_destination_pool_address: string | null } | null;
};

/** Market data for a token: price, market cap, FDV, 24h volume, launchpad status. */
export async function tokenData(mint: string): Promise<TokenData> {
  const r = await cg<{ data: { attributes: TokenData } }>(`/onchain/networks/${NET}/tokens/${mint}`);
  return r.data.attributes;
}

export type TokenInfoFull = TokenInfo & {
  websites?: string[];
  twitter_handle?: string | null;
  telegram_handle?: string | null;
  discord_url?: string | null;
  description?: string | null;
  categories?: string[];
  gt_score_details?: Record<string, number> | null;
  gt_verified?: boolean;
  launchpad_details?: TokenData["launchpad_details"];
  holders: { count: number | null; distribution_percentage: Record<string, string | null> | null } | null;
};

export async function tokenInfoFull(mint: string): Promise<TokenInfoFull> {
  const r = await cg<{ data: { attributes: TokenInfoFull } }>(`/onchain/networks/${NET}/tokens/${mint}/info`);
  return r.data.attributes;
}

/** Daily candles for a token across its pools: [unixSeconds, open, high, low, close, volumeUsd], newest first. */
export async function tokenDailyCandles(mint: string, days = 180): Promise<number[][]> {
  const r = await cg<{ data: { attributes: { ohlcv_list: number[][] } } }>(`/onchain/networks/${NET}/tokens/${mint}/ohlcv/day`, { limit: days });
  return r.data?.attributes?.ohlcv_list ?? [];
}

export type TopTrader = { address: string; realizedPnlUsd: number; buys: number; sells: number };

/** The wallets that made the most profit trading this token. */
export async function topTraders(mint: string, n = 10): Promise<TopTrader[]> {
  type Raw = { address: string; realized_pnl_usd: string | null; total_buy_count: number; total_sell_count: number };
  const r = await cg<{ data: { attributes: { traders: Raw[] } } }>(`/onchain/networks/${NET}/tokens/${mint}/top_traders`, { sort: "realized_pnl_usd_desc" });
  return (r.data?.attributes?.traders ?? []).slice(0, n).map((t) => ({ address: t.address, realizedPnlUsd: Number(t.realized_pnl_usd ?? 0), buys: t.total_buy_count, sells: t.total_sell_count }));
}

export type CoinListing = {
  id: string;
  marketCapRank: number | null;
  categories: string[];
  ath: number | null;
  athDate: string | null;
  athChangePct: number | null;
  atl: number | null;
  atlDate: string | null;
  change7d: number | null;
  change30d: number | null;
  homepage: string | null;
  watchlists: number | null;
};

/** The token's main CoinGecko listing, when it has one. */
export async function coinListing(id: string): Promise<CoinListing> {
  type Raw = {
    id: string;
    market_cap_rank: number | null;
    categories: string[];
    watchlist_portfolio_users?: number | null;
    links?: { homepage?: string[] };
    market_data?: {
      ath?: { usd?: number };
      ath_date?: { usd?: string };
      ath_change_percentage?: { usd?: number };
      atl?: { usd?: number };
      atl_date?: { usd?: string };
      price_change_percentage_7d?: number | null;
      price_change_percentage_30d?: number | null;
    };
  };
  const d = await cg<Raw>(`/coins/${id}`, { localization: false, tickers: false, community_data: false, developer_data: false, sparkline: false });
  const m = d.market_data ?? {};
  return {
    id: d.id,
    marketCapRank: d.market_cap_rank ?? null,
    categories: d.categories ?? [],
    ath: m.ath?.usd ?? null,
    athDate: m.ath_date?.usd ?? null,
    athChangePct: m.ath_change_percentage?.usd ?? null,
    atl: m.atl?.usd ?? null,
    atlDate: m.atl_date?.usd ?? null,
    change7d: m.price_change_percentage_7d ?? null,
    change30d: m.price_change_percentage_30d ?? null,
    homepage: d.links?.homepage?.find((h) => h) ?? null,
    watchlists: d.watchlist_portfolio_users ?? null,
  };
}

export type MarketMood = { solChange24h: number | null; marketChange24h: number | null };
let moodCache: { at: number; v: MarketMood } | null = null;

/** SOL's and the whole crypto market's 24h change, cached for 10 minutes (shared by every alert). */
export async function marketMood(): Promise<MarketMood> {
  if (moodCache && Date.now() - moodCache.at < 600_000) return moodCache.v;
  const [sol, global] = await Promise.all([
    cg<{ solana?: { usd_24h_change?: number } }>("/simple/price", { ids: "solana", vs_currencies: "usd", include_24hr_change: true }).catch(() => null),
    cg<{ data?: { market_cap_change_percentage_24h_usd?: number } }>("/global").catch(() => null),
  ]);
  const v = { solChange24h: sol?.solana?.usd_24h_change ?? null, marketChange24h: global?.data?.market_cap_change_percentage_24h_usd ?? null };
  if (v.solChange24h !== null || v.marketChange24h !== null) moodCache = { at: Date.now(), v };
  return v;
}

export type CategoryMove = { id: string; name: string; marketCapUsd: number; change24hPct: number | null };
let catCache: { at: number; v: CategoryMove[] } | null = null;

/** Every CoinGecko category with its 24h market-cap change, cached for 30 minutes. */
export async function categoryMoves(): Promise<CategoryMove[]> {
  if (catCache && Date.now() - catCache.at < 1_800_000) return catCache.v;
  const r = await cg<{ id: string; name: string; market_cap: number | null; market_cap_change_24h: number | null }[]>("/coins/categories");
  const v = r.map((c) => ({ id: c.id, name: c.name, marketCapUsd: c.market_cap ?? 0, change24hPct: c.market_cap_change_24h ?? null }));
  catCache = { at: Date.now(), v };
  return v;
}

/** The token's most specific CoinGecko category (the smallest one it belongs to), with how that category moved. */
export async function tokenCategory(mint: string): Promise<CategoryMove | null> {
  const info = await tokenInfo(mint);
  if (!info.coingecko_coin_id) return null;
  const [listing, all] = await Promise.all([coinListing(info.coingecko_coin_id), categoryMoves()]);
  const mine = all.filter((c) => listing.categories.includes(c.name) && c.marketCapUsd > 0 && c.change24hPct !== null);
  return mine.sort((a, b) => a.marketCapUsd - b.marketCapUsd)[0] ?? null;
}
