// Due-diligence memo: gathers price history, liquidity, holder concentration,
// security flags and same-category comparables into numbered facts, each with a
// link to the data behind it. Gemini writes a short memo citing those facts as
// [F3]; without Gemini a template writes it from the same facts. Every figure in
// the memo therefore traces back to a source.

import "server-only";
import { cg, tokenCategory, type CategoryMove } from "./coingecko";
import { explainMove } from "./explain";
import { generate, geminiConfigured } from "./gemini";
import { getJson, setJson } from "./store";
import { tokenProfile, type TokenProfile } from "./token-profile";
import { agentVerdict, ACTION_LABEL, type Verdict } from "./verdict";
import { linkFigures } from "./memo-figures";

/** "[F1, F2]" or "[F1,F2]" → "[F1][F2]", so every citation can become its own link. */
export const splitCitations = (s: string) => s.replace(/\[(F\d+(?:\s*,\s*F\d+)+)\]/g, (_, list: string) => list.split(/\s*,\s*/).map((x) => `[${x}]`).join(""));

export type Fact = { id: string; text: string; source: { label: string; href: string } };
export type Peer = { id: string; name: string; symbol: string; marketCapUsd: number | null; change24hPct: number | null; change7dPct: number | null };
export type Memo = {
  mint: string;
  symbol: string;
  name: string;
  verdict: Verdict;
  summary: string;
  sections: { title: string; body: string }[];
  facts: Fact[];
  category: CategoryMove | null;
  peers: Peer[];
  visual: MemoVisual;
  by: "ai" | "template";
  writtenAt: string;
};

/** Numbers for the memo's charts and tiles; each points at the fact (and so the source) behind it. */
export type MemoVisual = {
  tiles: { label: string; value: string; sub: string | null; tone: "good" | "warn" | "bad" | "neutral"; factId: string | null }[];
  peak: { priceUsd: number; peakUsd: number; fromPeakPct: number; factId: string | null } | null;
  holders: { top10: number; next10: number; next20: number; rest: number; factId: string | null } | null;
  moves: { label: string; change24hPct: number | null; change7dPct: number | null; self: boolean; factId: string | null }[];
  checks: { label: string; ok: boolean; factId: string | null }[];
};

/** Chart and tile data from the same profile the facts came from. */
export function buildVisual(p: TokenProfile, facts: Fact[], category: CategoryMove | null, peers: Peer[]): MemoVisual {
  const idOf = (re: RegExp) => facts.find((f) => re.test(f.text))?.id ?? null;
  const m = p.market;
  const h = p.history;
  const tiles: MemoVisual["tiles"] = [];
  if (m.priceUsd !== null) tiles.push({ label: "Price", value: price(m.priceUsd), sub: h.change.d1 !== null ? `${pct(h.change.d1)} 24h` : null, tone: (h.change.d1 ?? 0) <= -15 ? "bad" : (h.change.d1 ?? 0) < 0 ? "warn" : "good", factId: idOf(/^Price \$/) });
  if (h.fromPeakPct !== null) tiles.push({ label: "From its peak", value: `${h.fromPeakPct.toFixed(0)}%`, sub: h.peak ? `peak ${price(h.peak.priceUsd)}` : null, tone: h.fromPeakPct <= -70 ? "bad" : h.fromPeakPct <= -40 ? "warn" : "good", factId: idOf(/its peak$/) });
  if (m.liquidityUsd !== null) tiles.push({ label: "Liquidity", value: usd(m.liquidityUsd), sub: `${m.pools} pools`, tone: m.liquidityUsd < 20_000 ? "bad" : m.liquidityUsd < 100_000 ? "warn" : "good", factId: idOf(/^Liquidity/) });
  if (m.maxPositionUsd !== null) tiles.push({ label: "Safe exit size", value: usd(m.maxPositionUsd), sub: "under 2% extra cost", tone: m.maxPositionUsd < 500 ? "bad" : m.maxPositionUsd < 2000 ? "warn" : "good", factId: idOf(/^Largest sale/) });
  if (p.holders.count !== null) tiles.push({ label: "Holders", value: p.holders.count.toLocaleString("en-US"), sub: p.holders.change7dPct !== null ? `${pct(p.holders.change7dPct)} 7d` : null, tone: (p.holders.change7dPct ?? 0) < -3 ? "warn" : "good", factId: idOf(/holders/) });
  if (p.about.gtScore !== null) tiles.push({ label: "Trust score", value: `${Math.round(p.about.gtScore)}/100`, sub: "GeckoTerminal", tone: p.about.gtScore < 40 ? "warn" : "good", factId: idOf(/trust score/) });

  const peak = h.peak && m.priceUsd !== null && h.fromPeakPct !== null ? { priceUsd: m.priceUsd, peakUsd: h.peak.priceUsd, fromPeakPct: h.fromPeakPct, factId: idOf(/its peak$/) } : null;
  const hs = p.holders;
  const holders = hs.top10Pct !== null ? { top10: hs.top10Pct, next10: hs.next10Pct ?? 0, next20: hs.next20Pct ?? 0, rest: hs.restPct ?? Math.max(0, 100 - hs.top10Pct - (hs.next10Pct ?? 0) - (hs.next20Pct ?? 0)), factId: idOf(/largest wallets/) } : null;

  const moves: MemoVisual["moves"] = [{ label: p.symbol, change24hPct: h.change.d1, change7dPct: h.change.d7, self: true, factId: idOf(/^Price change 24h/) }];
  if (category?.change24hPct !== null && category) moves.push({ label: category.name, change24hPct: category.change24hPct, change7dPct: null, self: false, factId: idOf(/^Category/) });
  for (const q of peers) moves.push({ label: q.symbol, change24hPct: q.change24hPct, change7dPct: q.change7dPct, self: false, factId: facts.find((f) => f.text.startsWith(`Peer ${q.name} (`))?.id ?? null });

  const has = (id: string) => p.risk.signals.some((s) => s.id === id);
  const checks: MemoVisual["checks"] = [
    { label: "Can be sold", ok: !has("honeypot") && !has("non-transferable") && !has("paused"), factId: null },
    { label: "No freeze power", ok: !has("freeze"), factId: null },
    { label: "No mint power", ok: !has("mint"), factId: null },
    { label: "Nobody can take tokens", ok: !has("permanent-delegate"), factId: null },
    { label: "Creator not selling", ok: !has("creator-selling"), factId: idOf(/creator holds/) },
    { label: "Liquidity locked", ok: (p.risk.facts.lockedLiquidityPct ?? 0) >= 50, factId: idOf(/main pool's liquidity is locked/) },
  ].map((c) => ({ ...c, factId: c.factId ?? idOf(new RegExp(c.label.split(" ").pop()!, "i")) ?? idOf(/^(Warning|No warning)/) }));
  return { tiles, peak, holders, moves, checks };
}

const usd = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(2)}`);
const price = (n: number) => (n >= 1 ? `$${n.toFixed(2)}` : n >= 0.01 ? `$${n.toFixed(4)}` : `$${n.toPrecision(3)}`);
const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;
const day = (iso: string) => new Date(iso).toISOString().slice(0, 10);

/** Same-category coins closest in size to this one (CoinGecko /coins/markets by category). */
export async function peersOf(category: CategoryMove, marketCapUsd: number | null, selfId: string | null, n = 4): Promise<Peer[]> {
  type Row = { id: string; name: string; symbol: string; market_cap: number | null; price_change_percentage_24h_in_currency?: number | null; price_change_percentage_7d_in_currency?: number | null };
  const rows = await cg<Row[]>("/coins/markets", { vs_currency: "usd", category: category.id, order: "market_cap_desc", per_page: 250, price_change_percentage: "24h,7d" });
  const target = Math.log10(Math.max(marketCapUsd ?? 1e6, 1));
  return rows
    .filter((r) => r.id !== selfId && r.market_cap && r.market_cap > 0)
    .sort((a, b) => Math.abs(Math.log10(a.market_cap!) - target) - Math.abs(Math.log10(b.market_cap!) - target))
    .slice(0, n)
    .map((r) => ({ id: r.id, name: r.name, symbol: r.symbol.toUpperCase(), marketCapUsd: r.market_cap, change24hPct: r.price_change_percentage_24h_in_currency ?? null, change7dPct: r.price_change_percentage_7d_in_currency ?? null }));
}

/** Every figure the memo may use, numbered, each with its source link. */
export function buildFacts(p: TokenProfile, category: CategoryMove | null, peers: Peer[]): Fact[] {
  const facts: Fact[] = [];
  const gt = { label: "GeckoTerminal (CoinGecko on-chain data)", href: `https://www.geckoterminal.com/solana/tokens/${p.mint}` };
  const coin = p.about.coingeckoId ? { label: "CoinGecko", href: `https://www.coingecko.com/en/coins/${p.about.coingeckoId}` } : gt;
  const solscan = { label: "Solscan", href: `https://solscan.io/token/${p.mint}` };
  const add = (text: string, source: Fact["source"]) => facts.push({ id: `F${facts.length + 1}`, text, source });
  const m = p.market;
  const h = p.history;

  if (m.priceUsd !== null) add(`Price ${price(m.priceUsd)}`, gt);
  if (m.marketCapUsd !== null) add(`Market cap ${usd(m.marketCapUsd)}${p.about.marketCapRank ? ` (rank #${p.about.marketCapRank})` : ""}`, coin);
  if (m.volume24hUsd !== null) add(`24h trading volume ${usd(m.volume24hUsd)}`, gt);
  if (m.liquidityUsd !== null) add(`Liquidity ${usd(m.liquidityUsd)} across ${m.pools} pools`, gt);
  if (p.risk.facts.lockedLiquidityPct !== null && p.risk.facts.mainPool)
    add(`${Math.round(p.risk.facts.lockedLiquidityPct)}% of the main pool's liquidity is locked`, { label: "Main pool on GeckoTerminal", href: `https://www.geckoterminal.com/solana/pools/${p.risk.facts.mainPool.address}` });
  if (h.firstSeen && h.ageDays !== null) add(`First traded ${day(h.firstSeen)} (${Math.round(h.ageDays)} days ago)`, gt);
  if (h.launchpad) add(h.launchpad.graduated ? `Left its launchpad${h.launchpad.graduatedAt ? ` on ${day(h.launchpad.graduatedAt)}` : ""}` : `Still on its launchpad, ${Math.round(h.launchpad.progressPct ?? 0)}% to graduating`, gt);
  if (h.peak) add(`Peak price ${price(h.peak.priceUsd)} on ${day(h.peak.date)}`, h.peak.source === "coingecko" ? coin : gt);
  if (h.fromPeakPct !== null) add(`${Math.abs(h.fromPeakPct).toFixed(0)}% ${h.fromPeakPct < 0 ? "below" : "above"} its peak`, h.peak?.source === "coingecko" ? coin : gt);
  for (const [k, label] of [["d1", "24h"], ["d7", "7d"], ["d30", "30d"]] as const) if (h.change[k] !== null) add(`Price change ${label}: ${pct(h.change[k]!)}`, coin);
  if (h.biggestDay) add(`Worst day: ${pct(h.biggestDay.changePct)} on ${day(h.biggestDay.date)}`, gt);
  if (h.ran && h.ran.multiple >= 2) add(`Up ${h.ran.multiple.toFixed(1)}× since its first trade at ${price(h.ran.firstPrice)}`, gt);
  if (p.holders.count !== null) add(`${p.holders.count.toLocaleString("en-US")} holders${p.holders.change7dPct !== null ? ` (${pct(p.holders.change7dPct)} in 7 days)` : ""}`, gt);
  if (p.holders.top10Pct !== null) add(`The 10 largest wallets hold ${p.holders.top10Pct.toFixed(1)}% of supply (pools included)`, gt);
  if (p.risk.facts.creatorHoldingPct !== null) add(`The creator holds ${p.risk.facts.creatorHoldingPct.toFixed(1)}% of supply${p.risk.facts.creatorHoldingSource === "solana" ? " (read on-chain)" : ""}`, solscan);
  if (p.topTradersProfitUsd && p.topTradersProfitUsd > 0) add(`Its 10 most profitable traders made ${usd(p.topTradersProfitUsd)} in realized profit`, gt);
  if (m.maxPositionUsd !== null) add(`Largest sale under 2% extra cost: about ${usd(m.maxPositionUsd)} (live Jupiter quotes)`, { label: "Jupiter quotes", href: `https://jup.ag/swap/${p.mint}-USDC` });
  if (p.about.gtScore !== null) add(`GeckoTerminal trust score ${Math.round(p.about.gtScore)}/100`, gt);
  for (const s of p.risk.signals.slice(0, 6)) add(`Warning (${s.severity}): ${s.title}. ${s.detail}`, s.evidence.find((e) => e.href)?.href ? { label: s.evidence.find((e) => e.href)!.label, href: s.evidence.find((e) => e.href)!.href! } : solscan);
  if (!p.risk.signals.length) add("No warning sign in Outpost's checks (creator selling, holders leaving, liquidity, freeze/mint powers, Token-2022 traps)", solscan);
  if (category?.change24hPct !== null && category) add(`Category "${category.name}": ${pct(category.change24hPct!)} market cap in 24h`, { label: `CoinGecko: ${category.name}`, href: `https://www.coingecko.com/en/categories/${category.id}` });
  for (const q of peers)
    add(
      `Peer ${q.name} (${q.symbol}): market cap ${q.marketCapUsd ? usd(q.marketCapUsd) : "n/a"}${q.change24hPct !== null ? `, 24h ${pct(q.change24hPct)}` : ""}${q.change7dPct !== null ? `, 7d ${pct(q.change7dPct)}` : ""}`,
      { label: `CoinGecko: ${q.name}`, href: `https://www.coingecko.com/en/coins/${q.id}` },
    );
  return facts;
}

const MEMO_SYSTEM = [
  "You are Outpost, writing a short due-diligence memo on one Solana token for someone deciding whether to buy, hold or sell.",
  "Use ONLY the numbered facts given. After every figure or claim, cite its fact like [F3]. Never write a number that isn't in a fact. Never invent facts.",
  'Reply with JSON only: {"summary":"<2 sentences>","sections":[{"title":"Price history","body":"..."},{"title":"Liquidity and exit","body":"..."},{"title":"Who holds it","body":"..."},{"title":"Security","body":"..."},{"title":"Compared with its category","body":"..."}]}.',
  "Each body: 1 to 3 plain sentences. Skip a section only when no fact covers it. Compare with peers by market cap and recent moves when peer facts exist.",
  "No markdown, no financial-advice disclaimer (the app adds one), no mention that you are an AI.",
].join("\n");

/** Template memo from the facts, used when Gemini isn't available. */
function templateMemo(facts: Fact[]): { summary: string; sections: { title: string; body: string }[] } {
  const pick = (re: RegExp) => facts.filter((f) => re.test(f.text)).map((f) => `${f.text} [${f.id}].`).join(" ");
  const sections = [
    { title: "Price history", body: pick(/^(Price|Peak|First traded|Left its|Still on|Worst day|Up \d|\d+% (below|above))/) },
    { title: "Liquidity and exit", body: pick(/^(Liquidity|24h trading|Largest sale|\d+% of the main pool)/) },
    { title: "Who holds it", body: pick(/^([\d,]+ holders|The 10 largest|The creator holds|Its 10 most)/) },
    { title: "Security", body: pick(/^(Warning|No warning|GeckoTerminal trust)/) },
    { title: "Compared with its category", body: pick(/^(Category|Peer)/) },
  ].filter((s) => s.body);
  const key = [/^Price \$/, /% below its peak|% above its peak/, /^Liquidity/, /largest wallets/].map((re) => facts.find((f) => re.test(f.text))).filter((f): f is Fact => !!f);
  const summary = key.length ? key.map((f) => `${f.text} [${f.id}]`).join("; ") + "." : "Not enough data for a summary.";
  return { summary, sections };
}

/** Write (or return the cached) memo for a token. Cached for 30 minutes. */
export async function writeMemo(mint: string): Promise<Memo> {
  const cached = await getJson<Memo>(`memo2:${mint}`).catch(() => null);
  if (cached) return cached;
  const p = await tokenProfile(mint);
  const category = await tokenCategory(mint).catch(() => null);
  const peers = category ? await peersOf(category, p.market.marketCapUsd, p.about.coingeckoId).catch(() => []) : [];
  const facts = buildFacts(p, category, peers);
  const ex = await explainMove(p.risk).catch(() => null);
  const verdict = await agentVerdict(p.risk, ex);

  let body = templateMemo(facts);
  let by: Memo["by"] = "template";
  if (geminiConfigured()) {
    try {
      const raw = await generate({
        system: MEMO_SYSTEM,
        prompt: JSON.stringify({ token: `${p.name} (${p.symbol})`, outpostCall: `${ACTION_LABEL[verdict.action]}: ${verdict.reason}`, facts: facts.map((f) => ({ id: f.id, text: f.text })) }),
        json: true,
        maxTokens: 1200,
        timeoutMs: 15_000,
      });
      const j = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")) as { summary?: string; sections?: { title?: string; body?: string }[] };
      const ids = new Set(facts.map((f) => f.id));
      // Drop citations to facts that don't exist.
      const clean = (s: string) => splitCitations(s).replace(/\[(F\d+)\]/g, (m, id) => (ids.has(id) ? m : "")).trim();
      const sections = (j.sections ?? []).filter((s) => s.title && s.body).map((s) => ({ title: s.title!, body: clean(s.body!) }));
      if (j.summary && sections.length) {
        body = { summary: clean(j.summary), sections };
        by = "ai";
      }
    } catch (err) {
      console.error("gemini memo failed", err instanceof Error ? err.message : err);
    }
  }
  const memo: Memo = { mint, symbol: p.symbol, name: p.name, verdict, ...body, facts, category, peers, visual: buildVisual(p, facts, category, peers), by, writtenAt: new Date().toISOString() };
  await setJson(`memo2:${mint}`, memo, 30 * 60).catch(() => {});
  return memo;
}

const bar = (share: number, width = 10) => {
  const n = share > 0 ? Math.max(1, Math.min(width, Math.round((share / 100) * width))) : 0;
  return "█".repeat(n) + "░".repeat(width - n);
};
const SECTION_ICON: Record<string, string> = { "Price history": "📈", "Liquidity and exit": "💧", "Who holds it": "👥", Security: "🔒", "Compared with its category": "🏷" };
const TILE_ICON: Record<string, string> = { Price: "💵", "From its peak": "📉", Liquidity: "💧", "Safe exit size": "🚪", Holders: "👥", "Trust score": "🛡" };
const TONE_DOT = { good: "🟢", warn: "🟠", bad: "🔴", neutral: "⚪️" } as const;

/** Telegram HTML: an at-a-glance block, text charts, checks, then the memo with every figure a tappable link to its source. */
export function memoHtml(m: Memo, esc: (s: string) => string): string {
  const byId = new Map(m.facts.map((f) => [f.id, f]));
  const link = (text: string, f: Fact | undefined | null) => (f ? `<a href="${esc(f.source.href)}">${esc(text)}</a>` : esc(text));
  const rich = (text: string) => linkFigures(text, byId).map((seg) => (seg.fact ? link(seg.text, seg.fact as Fact) : esc(seg.text))).join("");
  const v = m.visual;
  const out = [`📝 <b>Due diligence · ${esc(m.name)} (${esc(m.symbol)})</b>`, `🧭 <b>Outpost: ${ACTION_LABEL[m.verdict.action]}</b>`, `<i>${esc(m.verdict.reason)}</i>`, "", rich(m.summary)];

  if (v?.tiles.length) {
    out.push("", "<b>📊 At a glance</b>");
    for (const t of v.tiles) out.push(`${TILE_ICON[t.label] ?? TONE_DOT[t.tone]} ${esc(t.label)}: <b>${link(t.value, t.factId ? byId.get(t.factId) : null)}</b>${t.sub ? ` · ${esc(t.sub)}` : ""} ${TONE_DOT[t.tone]}`);
  }
  if (v?.peak) out.push("", `<b>📉 Price vs its peak</b>`, `<code>now ${bar((v.peak.priceUsd / v.peak.peakUsd) * 100)} peak</code>`, `${link(`${Math.abs(v.peak.fromPeakPct).toFixed(0)}% below its peak`, v.peak.factId ? byId.get(v.peak.factId) : null)}`);
  if (v?.holders) {
    const rows = [
      ["Top 10", v.holders.top10],
      ["11–20", v.holders.next10],
      ["21–40", v.holders.next20],
      ["Rest", v.holders.rest],
    ] as const;
    out.push("", `<b>👥 Who holds the supply</b>`, `<pre>${rows.map(([l, x]) => `${l.padEnd(7)}${bar(x)} ${x.toFixed(1).padStart(5)}%`).join("\n")}</pre>`);
  }
  const moves = (v?.moves ?? []).filter((x) => x.change24hPct !== null);
  if (moves.length > 1) {
    const max = Math.max(5, ...moves.map((x) => Math.abs(x.change24hPct!)));
    const lines = moves.map((x) => {
      const c = x.change24hPct!;
      const name = !x.self && x.label.includes(" ") ? x.label.split(" ")[0] : x.label; // the category: "Pump.fun Ecosystem" → "Pump.fun"
      const label = (x.self ? `▸ ${name}` : name).slice(0, 11).padEnd(11);
      return `${label} ${c < 0 ? "▼" : "▲"}${(`${c > 0 ? "+" : ""}${c.toFixed(1)}%`).padStart(7)} ${"█".repeat(Math.max(1, Math.round((Math.abs(c) / max) * 8)))}`;
    });
    out.push("", "<b>🏷 24h move vs its category and peers</b>", `<pre>${esc(lines.join("\n"))}</pre>`);
  }
  if (v?.checks.length) {
    const cells = v.checks.map((c) => `${c.ok ? "✅" : "❌"} ${esc(c.label)}`);
    const rows: string[] = [];
    for (let i = 0; i < cells.length; i += 2) rows.push(cells.slice(i, i + 2).join("   "));
    out.push("", "<b>🔒 Security</b>", ...rows);
  }
  // The charts above already cover liquidity, holders and security; keep the write-ups they can't show.
  const SHOWN_AS_CHARTS = new Set([
    ...(v?.tiles.some((t) => t.label === "Liquidity") ? ["Liquidity and exit"] : []),
    ...(v?.holders ? ["Who holds it"] : []),
    ...(v?.checks.length ? ["Security"] : []),
  ]);
  for (const sec of m.sections.filter((x) => !SHOWN_AS_CHARTS.has(x.title))) out.push("", `<b>${SECTION_ICON[sec.title] ?? "•"} ${esc(sec.title)}</b>`, rich(sec.body));
  out.push("", "<i>Tap any blue figure to open the data behind it (CoinGecko, GeckoTerminal, Solscan, Jupiter). Not financial advice.</i>");
  return out.join("\n");
}
