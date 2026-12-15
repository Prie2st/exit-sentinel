// The risk engine: for every token a wallet holds, look for the signs that usually
// come before holders lose money, and explain each one with its evidence.
//
// Each signal is a plain rule over CoinGecko data, never a guess:
//   - can't sell (honeypot), issuer can freeze or print more tokens
//   - the creator is selling, or still holds a large share
//   - a few wallets hold most of the supply, and big holders are leaving
//   - holders are leaving (holder count falling)
//   - heavy selling right now (sellers outnumber buyers, price falling fast)
//   - liquidity that can be pulled, or too thin for the position you hold
// plus on-chain checks read from Solana itself (token-traps.ts): Token-2022
// powers such as a permanent delegate, transfer fees, transfer hooks or pausing,
// and whether the wallet's own tokens are frozen.

import "server-only";
import {
  holdersChart,
  lockedLiquidityPct,
  tokenInfo,
  tokenPools,
  topHolders,
  walletBalances,
  walletTradesInToken,
  type BalanceRow,
} from "./coingecko";
import { walletShareOfMint } from "./solana";
import { frozenMints, frozenSignal, mintTraps } from "./token-traps";
import { SEVERITY_RANK, type Severity, type Signal, type TokenRisk, type WalletScan } from "./types";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const WSOL = "So11111111111111111111111111111111111111112";
const NATIVE_SOL = "11111111111111111111111111111111";
// Not worth scanning: stablecoins and SOL itself.
const SKIP = new Set([USDC, "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", WSOL, NATIVE_SOL, "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB", "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo"]);
const MAX_TOKENS = 15;

const solscanAcct = (a: string) => `https://solscan.io/account/${a}`;
const solscanTx = (h: string) => `https://solscan.io/tx/${h}`;
const pool = (a: string) => `https://www.geckoterminal.com/solana/pools/${a}`;
const fmtUsd = (n: number) => (Math.abs(n) >= 1000 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(2)}`);
const fmtPct = (n: number, d = 1) => `${n > 0 ? "+" : ""}${n.toFixed(d)}%`;

async function settle<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

/** Percentage change of the holder count between the latest point and `hoursAgo`. */
function holdersChange(series: [string, number][], hoursAgo: number): number | null {
  if (series.length < 2) return null;
  const last = series[series.length - 1];
  const target = Date.parse(last[0]) - hoursAgo * 3600_000;
  let past: [string, number] | null = null;
  for (const p of series) if (Date.parse(p[0]) <= target) past = p;
  if (!past || !past[1]) return null;
  return ((last[1] - past[1]) / past[1]) * 100;
}

export async function scanToken(mint: string, row?: Pick<BalanceRow, "balance" | "value_usd" | "price_usd" | "symbol" | "name">): Promise<TokenRisk> {
  const [info, pools, holders7d, top, traps] = await Promise.all([settle(tokenInfo(mint)), settle(tokenPools(mint)), settle(holdersChart(mint, 7)), settle(topHolders(mint, 10)), settle(mintTraps(mint))]);
  const main = pools?.[0] ?? null;
  const locked = main ? await settle(lockedLiquidityPct(main.address)) : null;

  const valueUsd = Number(row?.value_usd ?? 0);
  const signals: Signal[] = [];
  const add = (s: Signal) => signals.push(s);

  // 1. Can it even be sold? Can the issuer interfere?
  if (info?.is_honeypot === "yes") {
    add({ id: "honeypot", severity: "critical", title: "This token can't be sold", detail: "CoinGecko flags it as a honeypot: buying works, selling doesn't.", evidence: [] });
  }
  if (info?.freeze_authority === "yes") {
    add({ id: "freeze", severity: "high", title: "The issuer can freeze your tokens", detail: "Freeze authority is still active, so the issuer can lock any wallet's tokens, including yours.", evidence: [] });
  }
  if (info?.mint_authority === "yes") {
    add({ id: "mint", severity: "medium", title: "More tokens can be printed", detail: "Mint authority is still active, so the issuer can create new tokens and dilute holders.", evidence: [] });
  }

  // On-chain powers the issuer switched on (Token-2022), read from Solana directly.
  for (const t of traps?.signals ?? []) add(t);

  // 2. The creator.
  const creator = info?.developer_address ?? null;
  // Creator's share: read from Solana when possible (CoinGecko's figure can lag on new tokens).
  const cgCreatorPct = info?.developer_holding_percentage ? Number(info.developer_holding_percentage) : null;
  const chainCreatorPct = creator ? await settle(walletShareOfMint(creator, mint)) : null;
  const creatorPct = chainCreatorPct ?? cgCreatorPct;
  let creatorSales24h: number | null = null;
  if (creator) {
    const trades = await settle(walletTradesInToken(creator, mint, 72));
    if (trades) {
      const sells = trades.filter((t) => t.from_token_address === mint);
      const sold = sells.reduce((s, t) => s + Number(t.volume_in_usd), 0);
      const last24 = sells.filter((t) => Date.now() - Date.parse(t.block_timestamp) < 86400_000);
      const sold24 = last24.reduce((s, t) => s + Number(t.volume_in_usd), 0);
      creatorSales24h = sold24;
      if (sold >= 500) {
        add({
          id: "creator-selling",
          severity: sold24 >= 1000 ? "critical" : "high",
          title: "The creator is selling",
          detail: `The wallet that created this token sold ${fmtUsd(sold)} of it in the last 3 days${sold24 > 0 ? `, ${fmtUsd(sold24)} in the last 24 hours` : ""}.`,
          evidence: [{ label: "Creator wallet", href: solscanAcct(creator) }, ...sells.slice(0, 3).map((t) => ({ label: `Sale: ${fmtUsd(Number(t.volume_in_usd))}`, href: solscanTx(t.tx_hash) }))],
        });
      }
    }
    if (creatorPct !== null && creatorPct >= 10) {
      add({
        id: "creator-holds",
        severity: creatorPct >= 25 ? "high" : "medium",
        title: "The creator still holds a large share",
        detail: `The creator's wallet holds ${creatorPct.toFixed(1)}% of the supply${chainCreatorPct !== null ? " (read from Solana just now)" : ""}. If they sell, the price can collapse.`,
        evidence: [{ label: "Creator wallet", href: solscanAcct(creator) }],
      });
    }
  }

  // 3. Concentration: a few wallets holding most of the supply (pools excluded).
  let top10: number | null = null;
  if (top && top.length) {
    const real = top.filter((h) => !h.label || !/lp|pool|raydium|orca|meteora|pump/i.test(h.label));
    top10 = real.reduce((s, h) => s + h.percentage, 0);
    if (top10 >= 50) {
      add({
        id: "concentration",
        severity: top10 >= 70 ? "high" : "medium",
        title: "A few wallets control most of the supply",
        detail: `The 10 largest holders (excluding liquidity pools) own ${top10.toFixed(0)}% of all tokens. Any one of them selling can crash the price.`,
        evidence: real.slice(0, 3).map((h, i) => ({ label: `Holder #${i + 1}: ${h.percentage.toFixed(1)}%`, href: solscanAcct(h.address) })),
      });
    }
  } else if (info?.holders?.distribution_percentage?.top_10) {
    top10 = Number(info.holders.distribution_percentage.top_10);
  }

  // 4. Holders leaving.
  const ch24 = holders7d ? holdersChange(holders7d, 24) : null;
  const ch7d = holders7d ? holdersChange(holders7d, 24 * 6.5) : null;
  const holderCount = holders7d?.length ? holders7d[holders7d.length - 1][1] : info?.holders?.count ?? null;
  if (ch24 !== null && ch24 <= -2) {
    add({
      id: "holders-leaving",
      severity: ch24 <= -5 ? "high" : "medium",
      title: "Holders are leaving",
      detail: `The number of holders fell ${Math.abs(ch24).toFixed(1)}% in 24 hours${ch7d !== null ? ` (${fmtPct(ch7d)} over the week)` : ""}, to ${holderCount?.toLocaleString("en-US")}.`,
      evidence: [],
    });
  }

  // 5. Selling pressure right now, on the busiest pool.
  if (main) {
    const { h1 } = main.tx;
    const ratio = h1.buyers > 0 ? h1.sellers / h1.buyers : h1.sellers;
    if (main.priceChange.h1 <= -15 || (main.priceChange.h6 <= -30 && main.priceChange.h1 < 0)) {
      add({
        id: "dumping",
        severity: main.priceChange.h1 <= -25 ? "critical" : "high",
        title: "The price is falling fast",
        detail: `Down ${Math.abs(main.priceChange.h1).toFixed(1)}% in the last hour (${fmtPct(main.priceChange.h6)} over 6 hours) on its main pool.`,
        evidence: [{ label: main.name, href: pool(main.address) }],
      });
    }
    if (h1.sellers >= 10 && ratio >= 2) {
      add({
        id: "sell-pressure",
        severity: ratio >= 4 ? "high" : "medium",
        title: "Sellers outnumber buyers",
        detail: `${h1.sellers} wallets sold in the last hour against ${h1.buyers} that bought.`,
        evidence: [{ label: main.name, href: pool(main.address) }],
      });
    }

    // 6. Liquidity: can it be pulled, and can you get out?
    const ageDays = main.createdAt ? (Date.now() - Date.parse(main.createdAt)) / 86400_000 : null;
    if (locked !== null && locked < 50 && ageDays !== null && ageDays < 30 && main.reserveUsd > 0) {
      add({
        id: "unlocked-liquidity",
        severity: locked < 10 ? "high" : "medium",
        title: "Its liquidity can be pulled",
        detail: `Only ${locked.toFixed(0)}% of the main pool's liquidity is locked, and the pool is ${Math.max(1, Math.round(ageDays))} days old. Whoever added it can remove it.`,
        evidence: [{ label: main.name, href: pool(main.address) }],
      });
    }
    const totalReserve = (pools ?? []).reduce((s, p) => s + p.reserveUsd, 0);
    if (valueUsd > 0 && totalReserve > 0) {
      // In a constant-product pool, selling x% of one side moves the price by roughly 2x%.
      const share = valueUsd / (totalReserve / 2);
      if (share >= 0.02) {
        add({
          id: "thin-exit",
          severity: share >= 0.1 ? "high" : "medium",
          title: "Your position is large for its liquidity",
          detail: `Your ${fmtUsd(valueUsd)} is about ${(share * 100).toFixed(0)}% of one side of all its pools (${fmtUsd(totalReserve)} total). Selling it all at once would move the price a lot.`,
          evidence: [{ label: main.name, href: pool(main.address) }],
        });
      }
    } else if (totalReserve > 0 && totalReserve < 10_000) {
      add({ id: "tiny-liquidity", severity: "medium", title: "Very little liquidity", detail: `All its pools together hold ${fmtUsd(totalReserve)}.`, evidence: [{ label: main.name, href: pool(main.address) }] });
    }
  } else if (pools && pools.length === 0) {
    add({ id: "no-pools", severity: "high", title: "No market to sell into", detail: "CoinGecko finds no trading pool for this token.", evidence: [] });
  }

  // Tokenized stocks keep "freeze", "take back" and "pause" powers for legal compliance,
  // so for them these are context, not an emergency. Names can be faked, so we say so.
  const security = /\b(x?stocks?|securities|tokenized|prestocks?|etf|common stock|ordinary shares)\b/i.test(`${info?.name ?? row?.name ?? ""}`);
  if (security) {
    for (const [i, sig] of signals.entries()) {
      if (sig.id === "permanent-delegate" || sig.id === "pausable" || sig.id === "freeze") {
        signals[i] = {
          ...sig,
          severity: "medium",
          detail: `${sig.detail} This looks like a tokenized stock, whose issuer keeps this power for legal reasons, so you're trusting the issuer. If you don't recognise the issuer, treat it as a serious red flag.`,
        };
      }
    }
  }

  signals.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
  const level: Severity = signals[0]?.severity ?? "low";

  return {
    mint,
    symbol: info?.symbol ?? row?.symbol ?? mint.slice(0, 4),
    name: info?.name ?? row?.name ?? "Unknown token",
    image: info?.image_url && info.image_url !== "missing.png" ? info.image_url : null,
    balance: Number(row?.balance ?? 0),
    valueUsd,
    priceUsd: row?.price_usd ? Number(row.price_usd) : null,
    level,
    signals,
    facts: {
      liquidityUsd: pools ? pools.reduce((s, p) => s + p.reserveUsd, 0) : null,
      lockedLiquidityPct: locked,
      priceChange: main?.priceChange ?? null,
      holders: holderCount,
      holdersChange24hPct: ch24,
      holdersChange7dPct: ch7d,
      top10Pct: top10,
      creatorSales24h,
      creator,
      creatorHoldingPct: creatorPct,
      creatorHoldingSource: chainCreatorPct !== null ? "solana" : cgCreatorPct !== null ? "coingecko" : null,
      mainPool: main ? { address: main.address, name: main.name, dex: main.dex } : null,
      program: traps?.program ?? null,
      topHolders: (top ?? []).filter((h) => !h.label || !/lp|pool|raydium|orca|meteora|pump/i.test(h.label)).slice(0, 10).map((h) => ({ address: h.address, pct: h.percentage })),
    },
    error: !info && !pools ? "CoinGecko returned no data for this token." : undefined,
  };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export async function scanWallet(wallet: string): Promise<WalletScan> {
  const rows = await walletBalances(wallet);
  const totalValueUsd = rows.reduce((s, r) => s + Number(r.value_usd ?? 0), 0);
  const candidates = rows.filter((r) => !SKIP.has(r.address) && r.token_type !== "native").sort((a, b) => Number(b.value_usd ?? 0) - Number(a.value_usd ?? 0));
  const scanned = candidates.slice(0, MAX_TOKENS);
  const skipped = candidates.slice(MAX_TOKENS).map((r) => ({ symbol: r.symbol, reason: "Smaller holding, not scanned" }));

  const [tokens, frozen] = await Promise.all([mapLimit(scanned, 3, (r) => scanToken(r.address, r)), settle(frozenMints(wallet))]);
  for (const t of tokens) {
    if (frozen?.has(t.mint)) {
      t.signals.unshift(frozenSignal);
      t.level = "critical";
    }
  }
  tokens.sort((a, b) => SEVERITY_RANK[b.level] - SEVERITY_RANK[a.level] || b.valueUsd - a.valueUsd);

  return {
    wallet,
    scannedAt: new Date().toISOString(),
    totalValueUsd,
    atRiskValueUsd: tokens.filter((t) => SEVERITY_RANK[t.level] >= SEVERITY_RANK.high).reduce((s, t) => s + t.valueUsd, 0),
    tokens,
    skipped,
  };
}
