// New-pool scout: screens Solana pools opened in the last 24 hours (CoinGecko
// megafilter), checks each token (mint and freeze authority, honeypot, holder
// concentration, whether anyone has managed to sell), drops the obvious risks and
// writes a short brief with its reasons. Sent daily to chats that turn it on.

import "server-only";
import { APP_URL } from "./app-url";
import { cg, tokenInfo, toPool, type PoolRow, type RawPool } from "./coingecko";
import { getJson, setJson } from "./store";

export type ScoutRules = { minLiquidityUsd: number; minVolumeUsd: number; minHolders: number; maxTop10Pct: number };
export const DEFAULT_RULES: ScoutRules = { minLiquidityUsd: 10_000, minVolumeUsd: 5_000, minHolders: 100, maxTop10Pct: 50 };

export type ScoutPick = {
  mint: string;
  symbol: string;
  name: string;
  pool: PoolRow;
  ageHours: number;
  holders: number | null;
  top10Pct: number | null;
  gtScore: number | null;
  why: string; // why it passed, in plain words
};
export type ScoutBrief = {
  at: string;
  screened: number;
  passed: ScoutPick[];
  dropped: { reason: string; count: number; examples: string[] }[];
  rules: ScoutRules;
};

type Candidate = { mint: string; symbol: string; name: string; pool: PoolRow };

/** Pools opened in the last 24h with real liquidity, busiest first, one per token. */
export async function newPools(minLiquidityUsd: number): Promise<Candidate[]> {
  type Included = { id: string; type: string; attributes: { address: string; name: string; symbol: string } };
  const r = await cg<{ data: (RawPool & { relationships?: { base_token?: { data?: { id?: string } } } })[]; included?: Included[] }>("/onchain/pools/megafilter", {
    networks: "solana",
    sort: "h24_volume_usd_desc",
    pool_created_hour_max: 24,
    reserve_in_usd_min: minLiquidityUsd,
    include: "base_token",
    page: 1,
  });
  const tokens = new Map((r.included ?? []).filter((x) => x.type === "token").map((x) => [x.id, x.attributes]));
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const raw of r.data ?? []) {
    const tok = tokens.get(raw.relationships?.base_token?.data?.id ?? "");
    if (!tok || seen.has(tok.address)) continue;
    seen.add(tok.address);
    out.push({ mint: tok.address, symbol: tok.symbol, name: tok.name, pool: toPool(raw) });
  }
  return out;
}

/** Why a token fails the rules, or null when it passes. */
export function dropReason(
  c: { pool: Pick<PoolRow, "reserveUsd" | "volume" | "tx"> },
  info: { mint_authority: string | null; freeze_authority: string | null; is_honeypot: string | null; holders: number | null; top10Pct: number | null },
  rules: ScoutRules,
): string | null {
  if (info.is_honeypot === "yes") return "Flagged as a honeypot (can't be sold)";
  if (info.mint_authority && info.mint_authority !== "no") return "Mint authority still live (more can be printed)";
  if (info.freeze_authority && info.freeze_authority !== "no") return "Freeze authority still live";
  if (c.pool.reserveUsd < rules.minLiquidityUsd) return "Thin liquidity";
  if (c.pool.volume.h24 < rules.minVolumeUsd) return "Too little trading";
  if (c.pool.tx.h24.sells === 0) return "Nobody has sold yet (can't confirm it's sellable)";
  if (info.holders !== null && info.holders < rules.minHolders) return `Fewer than ${rules.minHolders} holders`;
  if (info.top10Pct !== null && info.top10Pct > rules.maxTop10Pct) return `Top 10 wallets hold over ${rules.maxTop10Pct}%`;
  return null;
}

const usd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}k` : `$${n.toFixed(0)}`);

export async function scout(rules: ScoutRules = DEFAULT_RULES, max = 5): Promise<ScoutBrief> {
  const candidates = (await newPools(rules.minLiquidityUsd)).slice(0, 15);
  const infos = await Promise.all(candidates.map((c) => tokenInfo(c.mint).catch(() => null)));
  const passed: ScoutPick[] = [];
  const drops = new Map<string, string[]>();
  candidates.forEach((c, i) => {
    const info = infos[i];
    const top10 = info?.holders?.distribution_percentage?.top_10;
    const facts = {
      mint_authority: info?.mint_authority ?? null,
      freeze_authority: info?.freeze_authority ?? null,
      is_honeypot: info?.is_honeypot ?? null,
      holders: info?.holders?.count ?? null,
      top10Pct: top10 ? Number(top10) : null,
    };
    const reason = info ? dropReason(c, facts, rules) : "No token data from CoinGecko yet";
    if (reason) {
      drops.set(reason, [...(drops.get(reason) ?? []), c.symbol]);
      return;
    }
    const ageHours = c.pool.createdAt ? (Date.now() - Date.parse(c.pool.createdAt)) / 3600_000 : 0;
    passed.push({
      mint: c.mint,
      symbol: c.symbol,
      name: c.name,
      pool: c.pool,
      ageHours,
      holders: facts.holders,
      top10Pct: facts.top10Pct,
      gtScore: info?.gt_score ?? null,
      why: [
        `${usd(c.pool.reserveUsd)} liquidity`,
        `${usd(c.pool.volume.h24)} traded`,
        facts.holders !== null ? `${facts.holders.toLocaleString("en-US")} holders` : "holder count not in yet",
        facts.top10Pct !== null ? `top 10 hold ${facts.top10Pct.toFixed(0)}%` : null,
        "mint and freeze revoked",
        `${c.pool.tx.h24.sells.toLocaleString("en-US")} sells went through`,
      ]
        .filter(Boolean)
        .join(", "),
    });
  });
  return {
    at: new Date().toISOString(),
    screened: candidates.length,
    passed: passed.slice(0, max),
    dropped: [...drops.entries()].map(([reason, ex]) => ({ reason, count: ex.length, examples: [...new Set(ex)].slice(0, 3) })).sort((a, b) => b.count - a.count),
    rules,
  };
}

/** The brief, cached for an hour so the daily send and /scout share one screening. */
export async function cachedScout(): Promise<ScoutBrief> {
  const hit = await getJson<ScoutBrief>("scout:latest").catch(() => null);
  if (hit && Date.now() - Date.parse(hit.at) < 3600_000) return hit;
  const b = await scout();
  await setJson("scout:latest", b, 6 * 3600).catch(() => {});
  return b;
}

/** Telegram HTML for the brief. */
export function scoutMessage(b: ScoutBrief, esc: (s: string) => string): string {
  const lines = [
    `🔭 <b>New-pool scout</b>: ${b.screened} Solana pools opened in the last 24h with ${usd(b.rules.minLiquidityUsd)}+ liquidity. <b>${b.passed.length} passed</b> Outpost's checks.`,
    "",
  ];
  for (const p of b.passed) {
    const links = [`<a href="https://www.geckoterminal.com/solana/pools/${p.pool.address}">pool</a>`, APP_URL ? `<a href="${APP_URL}/token?mint=${p.mint}">check</a>` : ""].filter(Boolean).join(" · ");
    lines.push(`✅ <b>${esc(p.symbol)}</b> (${Math.max(1, Math.round(p.ageHours))}h old): ${esc(p.why)}. ${links}`);
  }
  if (!b.passed.length) lines.push("Nothing passed today. That's normal: most new pools fail a basic check.");
  if (b.dropped.length) {
    lines.push("", "<b>Dropped</b>");
    for (const d of b.dropped) lines.push(`✖️ ${esc(d.reason)}: ${d.count} (${d.examples.map(esc).join(", ")})`);
  }
  lines.push("", "<i>Passing isn't a recommendation: new tokens are the riskiest. Data by CoinGecko API. /scout off to stop.</i>");
  return lines.join("\n");
}
