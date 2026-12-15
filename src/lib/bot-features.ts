// The Telegram versions of the website's tools: grouped menus, Market Radar, Exit
// intelligence, protection policies, Replay, agent performance, wallet forensics and
// shareable PNG reports. Screens are pure builders (testable); handlers fetch data with
// the same libraries the website uses and show the screen by editing the message.

import "server-only";
import QRCode from "qrcode";
import history from "@/app/replay/history.json";
import { APP_URL } from "./app-url";
import { CANCEL, HOME, back, crumbs, getSession, sendPng, setSession, show, uploading, type Screen, type Session } from "./bot-ui";
import { forensicsGraph, performanceChart, replayChart, reportCard } from "./cards";
import { tokenPrices, type BalanceRow } from "./coingecko";
import { explainMove } from "./explain";
import { investigate, type Investigation } from "./forensics";
import { order } from "./jupiter";
import { hour, scores, windows, type Call } from "./outcomes";
import { policyCode, presets, requestedPolicy, type Policy } from "./policy";
import { radar } from "./radar";
import { simulate, type Day } from "./replay";
import { getJson, getPrefs, getTokenWatch, listJson, readCalls, setJson, smembers, type RunLog } from "./store";
import { esc, type Button } from "./telegram";
import { tokenProfile } from "./token-profile";
import { ACTION_LABEL, agentVerdict } from "./verdict";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isAddress = (s: string) => BASE58.test(s.trim());
const short = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);
const usd = (n: number) => (Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(2)}`);
const price = (n: number) => (n >= 1 ? `$${n.toFixed(2)}` : n >= 0.01 ? `$${n.toFixed(4)}` : `$${n.toPrecision(3)}`);
const pct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
const solscan = (a: string, kind: "account" | "tx" | "token" = "account") => `https://solscan.io/${kind}/${a}`;
const web = (path: string) => (APP_URL ? `${APP_URL}${path}` : `https://getoutpost.vercel.app${path}`);

// =============================== Menus ===============================

export function homeScreen(): Screen {
  return {
    html: ["🛡 <b>Outpost</b>", "Solana portfolio protection and intelligence.", "", "Paste any <b>token</b> or <b>wallet</b> address at any time, or pick a section.", "", "<i>Read-only: I never ask for keys or seed phrases. Data by CoinGecko API.</i>"].join("\n"),
    buttons: [
      [
        { text: "👛 Wallet tools", callback_data: "nav:wallet" },
        { text: "🔎 Research", callback_data: "nav:research" },
      ],
      [
        { text: "🔔 Monitoring", callback_data: "nav:monitor" },
        { text: "📈 Agent performance", callback_data: "pf:7" },
      ],
      [
        { text: "⏪ Replay", callback_data: "rp:menu" },
        { text: "📡 Market Radar", callback_data: "rd:0:all" },
      ],
      [
        { text: "⚙️ Settings", callback_data: "m:settings" },
        { text: "❓ Help", callback_data: "m:help" },
      ],
      [{ text: "🌐 Open the website", url: web("") }],
    ],
  };
}

export function groupScreen(group: "wallet" | "research" | "monitor"): Screen {
  if (group === "wallet")
    return {
      html: [crumbs("Wallet tools"), "", "👛 <b>Wallet tools</b>", "Scan a wallet, see what you could really get out, and clean up approvals."].join("\n"),
      buttons: [
        [
          { text: "📋 Scan wallet", callback_data: "m:wallet" },
          { text: "🔔 My wallets", callback_data: "m:list" },
        ],
        [{ text: "🚪 Exit intelligence", callback_data: "ex:start" }],
        [{ text: "🧹 Wallet cleanup (signs on the website)", url: web("/cleanup") }],
        [HOME],
      ],
    };
  if (group === "research")
    return {
      html: [crumbs("Research"), "", "🔎 <b>Research</b>", "Check a token before you buy, see what's launching, and look behind the wallets."].join("\n"),
      buttons: [
        [
          { text: "🔎 Check token", callback_data: "m:check" },
          { text: "📡 Market Radar", callback_data: "rd:0:all" },
        ],
        [
          { text: "🕸 Wallet forensics", callback_data: "fo:ask" },
          { text: "🖼 Generate report", callback_data: "rep:ask" },
        ],
        [
          { text: "📝 AI due diligence", callback_data: "dd:ask" },
          { text: "🤖 Ask Outpost", callback_data: "ask:start" },
        ],
        [{ text: "🔭 New-pool scout", callback_data: "sc:now" }],
        [HOME],
      ],
    };
  return {
    html: [crumbs("Monitoring"), "", "🔔 <b>Monitoring</b>", "What Outpost watches for you, the rules it uses, and what it has sent."].join("\n"),
    buttons: [
      [
        { text: "👁 Watched tokens", callback_data: "m:tokens" },
        { text: "🔔 Watched wallets", callback_data: "m:list" },
      ],
      [
        { text: "🛡 Protection policy", callback_data: "po:menu" },
        { text: "🗂 Alert history", callback_data: "hist" },
      ],
      [
        { text: "☀️ Daily digest", callback_data: "m:settings" },
        { text: "🩺 Monitoring status", callback_data: "mon:status" },
      ],
      [HOME],
    ],
  };
}

/** Prompt for an address; the next message the user sends is used for `awaiting`. */
export function askScreen(title: string, text: string, backTo: string): Screen {
  return { html: [crumbs(title), "", text, "", "<i>Paste the address as your next message, or tap Cancel.</i>"].join("\n"), buttons: [[CANCEL, back(backTo)]] };
}

// =============================== Market Radar ===============================

type RadarItem = Awaited<ReturnType<typeof radar>>[number];
export const RADAR_FILTERS = { all: "All", clean: "No flags", flagged: "Flagged", fresh: "Under 6h" } as const;
export type RadarFilter = keyof typeof RADAR_FILTERS;
const RADAR_PAGE = 4;

export function filterRadar(items: RadarItem[], f: RadarFilter): RadarItem[] {
  const age = (i: RadarItem) => (i.pool.createdAt ? (Date.now() - Date.parse(i.pool.createdAt)) / hour : Infinity);
  if (f === "clean") return items.filter((i) => !i.labels.some((l) => l !== "Accumulation" && l !== "Recovery"));
  if (f === "flagged") return items.filter((i) => i.labels.some((l) => l === "Creator sales" || l === "Liquidity loss" || l === "Sell pressure"));
  if (f === "fresh") return items.filter((i) => age(i) < 6);
  return items;
}

export function radarScreen(all: RadarItem[], page: number, f: RadarFilter, at: number): Screen {
  const items = filterRadar(all, f);
  const pages = Math.max(1, Math.ceil(items.length / RADAR_PAGE));
  const p = Math.min(Math.max(0, page), pages - 1);
  const lines = [crumbs("Research", "Market Radar"), "", `📡 <b>Market Radar</b> · new Solana pools · ${RADAR_FILTERS[f]}`, `<i>Updated ${new Date(at).toISOString().slice(11, 16)} UTC · page ${p + 1}/${pages}</i>`];
  const rows: Button[][] = [];
  if (!items.length) lines.push("", "No pools match this filter right now. Try another filter or refresh.");
  items.slice(p * RADAR_PAGE, p * RADAR_PAGE + RADAR_PAGE).forEach((i, k) => {
    const n = p * RADAR_PAGE + k + 1;
    const ageH = i.pool.createdAt ? Math.max(0, (Date.now() - Date.parse(i.pool.createdAt)) / hour) : null;
    lines.push(
      "",
      `<b>${n}. ${esc(i.symbol)}</b>${ageH !== null ? ` · ${ageH < 1 ? "&lt;1" : Math.round(ageH)}h old` : ""}`,
      `📏 Measured: liquidity ${usd(i.pool.reserveUsd)} · 24h volume ${usd(i.pool.volume.h24)} · 1h ${pct(i.pool.priceChange.h1)} · 24h ${pct(i.pool.priceChange.h24)}`,
      `   1h trades: ${i.pool.tx.h1.buyers} buyers / ${i.pool.tx.h1.sellers} sellers${i.sold ? ` · creator sold ${usd(i.sold)}${i.tx ? ` (<a href="${solscan(i.tx, "tx")}">tx</a>)` : ""}` : ""}`,
      i.labels.length ? `🧭 Inferred: ${i.labels.map(esc).join(" · ")}` : "🧭 Inferred: no flags from Outpost's radar rules",
    );
    rows.push([
      { text: `🔎 ${i.symbol}`.slice(0, 24), callback_data: `k:${i.mint}` },
      { text: "👁 Watch", callback_data: `t:${i.mint}` },
      { text: "🖼 Report", callback_data: `rep:${i.mint}` },
      { text: "🕸 Wallets", callback_data: `fo:${i.mint}` },
    ]);
  });
  lines.push("", "<i>Measured = from CoinGecko pool data. Inferred = Outpost's labels from those numbers; not a recommendation.</i>");
  rows.push(
    (Object.keys(RADAR_FILTERS) as RadarFilter[]).map((k) => ({ text: (k === f ? "• " : "") + RADAR_FILTERS[k], callback_data: `rd:0:${k}` })),
    [
      ...(p > 0 ? [{ text: "◀️ Prev", callback_data: `rd:${p - 1}:${f}` }] : []),
      { text: "🔄 Refresh", callback_data: `rd:r:${f}` },
      ...(p < pages - 1 ? [{ text: "Next ▶️", callback_data: `rd:${p + 1}:${f}` }] : []),
    ],
    [{ text: "🔭 Daily new-pool brief", callback_data: "sc:sub" }, HOME],
  );
  return { html: lines.join("\n"), buttons: rows };
}

/** Radar results, shared by everyone for 5 minutes (they're public market data). */
export async function radarData(refresh = false): Promise<{ at: number; items: RadarItem[] }> {
  if (!refresh) {
    const hit = await getJson<{ at: number; items: RadarItem[] }>("radar:tg").catch(() => null);
    if (hit && Date.now() - hit.at < 5 * 60_000) return hit;
  }
  const items = await radar();
  const v = { at: Date.now(), items };
  await setJson("radar:tg", v, 3600).catch(() => {});
  return v;
}

// =============================== Exit intelligence ===============================

export type ExitRow = { pct: number; amount: number; outUsdc: number | null; minUsdc: number | null; marketUsd: number | null; gapPct: number | null; impactPct: number | null; error?: string };
export type ExitPick = { mint: string; symbol: string; balance: number; decimals: number; priceUsd: number | null; valueUsd: number | null };

export function exitWalletScreen(wallets: string[]): Screen {
  return {
    html: [crumbs("Wallet tools", "Exit intelligence"), "", "🚪 <b>Exit intelligence</b>", "How much could you really get out? Pick a wallet, then a token: I'll quote selling 25%, 50%, 75% and all of it into USDC with Jupiter, next to CoinGecko's market value.", "", "<i>Quotes only. Nothing is signed or sent from here.</i>"].join("\n"),
    buttons: [...wallets.slice(0, 5).map((w, i) => [{ text: `👛 ${short(w)}`, callback_data: `exw:${i}` }]), [{ text: "➕ Enter a wallet address", callback_data: "exnew" }], [back("wallet"), HOME]],
  };
}

export function exitTokenScreen(wallet: string, picks: ExitPick[]): Screen {
  const lines = [crumbs("Exit intelligence", short(wallet)), "", `🚪 <b>Pick a token</b> in <code>${short(wallet)}</code>`];
  if (!picks.length) lines.push("", "No tokens worth more than $1 here (SOL and stablecoins are left out).");
  return {
    html: lines.join("\n"),
    buttons: [...picks.map((p, i) => [{ text: `${p.symbol} · ${p.valueUsd !== null ? usd(p.valueUsd) : "no price"}`.slice(0, 40), callback_data: `ext:${i}` }]), [back("exstart"), HOME]],
  };
}

export function exitQuoteScreen(wallet: string, p: ExitPick, rows: ExitRow[], at: number): Screen {
  const lines = [crumbs("Exit intelligence", p.symbol), "", `🚪 <b>Exiting ${esc(p.symbol)}</b> from <code>${short(wallet)}</code>`, `You hold ${p.balance.toLocaleString("en-US", { maximumFractionDigits: 4 })} ${esc(p.symbol)}${p.valueUsd !== null ? ` (${usd(p.valueUsd)} at CoinGecko's price)` : ""}.`, ""];
  // Show a "min after slippage" column only when Jupiter returned a minimum different from the quote.
  const hasMin = rows.some((r) => r.minUsdc !== null && r.outUsdc !== null && Math.abs(r.minUsdc - r.outUsdc) > 0.005);
  const gap = (r: ExitRow) => (r.gapPct !== null ? (r.gapPct >= 0 ? "−" : "+") + Math.abs(r.gapPct).toFixed(1) + "%" : "—");
  const table = [
    `Sell   Market     You get   ${hasMin ? "Min       " : ""}vs market`,
    ...rows.map((r) =>
      r.error
        ? `${String(r.pct).padStart(3)}%  ${r.error}`
        : `${String(r.pct).padStart(3)}%  ${(r.marketUsd !== null ? usd(r.marketUsd) : "—").padEnd(10)} ${(r.outUsdc !== null ? usd(r.outUsdc) : "—").padEnd(9)} ${hasMin ? (r.minUsdc !== null ? usd(r.minUsdc) : "—").padEnd(9) + " " : ""}${gap(r)}`,
    ),
  ];
  lines.push(`<pre>${esc(table.join("\n"))}</pre>`);
  const full = rows.find((r) => r.pct === 100 && r.gapPct !== null);
  const small = rows.find((r) => r.pct === 25 && r.gapPct !== null);
  if (full && full.gapPct! >= 3)
    lines.push(`⚠️ Selling it all at once costs about <b>${full.gapPct!.toFixed(1)}%</b> versus market${small ? ` (25% costs ${small.gapPct!.toFixed(1)}%)` : ""}: the pools are thin. Selling in parts a few minutes apart usually recovers more.`);
  else if (full) lines.push(`✅ Selling everything costs about ${full.gapPct!.toFixed(1)}% versus market: liquidity looks deep enough for this size.`);
  lines.push(
    "",
    `<i>“Market” = CoinGecko's value of the tokens sold. “You get” = Jupiter's live quote in USDC. “vs market” = the difference: what thin liquidity and price impact cost you.${hasMin ? " “Min” = least you'd get after slippage." : ""} Quoted ${new Date(at).toISOString().slice(11, 19)} UTC; quotes expire within about a minute, so refresh before you sign. Nothing is executed from Telegram.</i>`,
  );
  return {
    html: lines.join("\n"),
    buttons: [
      [
        { text: "🔄 Refresh quotes", callback_data: "exq" },
        { text: "✏️ Custom %", callback_data: "exc" },
      ],
      [{ text: "🔐 Continue to sign on the website", url: web(`/exit?mint=${p.mint}&wallet=${wallet}`) }],
      [
        { text: "🔎 Check token", callback_data: `k:${p.mint}` },
        { text: "🖼 Report", callback_data: `rep:${p.mint}` },
      ],
      [back("exstart", "⬅️ Other token"), HOME],
    ],
  };
}

/** Jupiter quotes for selling shares of a holding into USDC, compared with CoinGecko's price. */
export async function exitQuotes(p: ExitPick, shares: number[]): Promise<ExitRow[]> {
  const prices = await tokenPrices([p.mint]).catch(() => ({}) as Record<string, number>);
  const px = prices[p.mint] ?? p.priceUsd;
  const out: ExitRow[] = [];
  for (const s of shares) {
    const amount = (p.balance * s) / 100;
    const raw = BigInt(Math.floor(amount * 10 ** p.decimals));
    const marketUsd = px ? amount * px : null;
    if (raw <= BigInt(0)) {
      out.push({ pct: s, amount, outUsdc: null, minUsdc: null, marketUsd, gapPct: null, impactPct: null, error: "too small" });
      continue;
    }
    try {
      const o = await order({ inputMint: p.mint, outputMint: USDC, amount: raw.toString() });
      const outUsdc = Number(o.outAmount) / 1e6;
      out.push({
        pct: s,
        amount,
        outUsdc,
        minUsdc: o.otherAmountThreshold ? Number(o.otherAmountThreshold) / 1e6 : null,
        marketUsd,
        gapPct: marketUsd ? ((marketUsd - outUsdc) / marketUsd) * 100 : null,
        impactPct: o.priceImpactPct !== undefined ? Number(o.priceImpactPct) * 100 : null,
      });
    } catch (err) {
      out.push({ pct: s, amount, outUsdc: null, minUsdc: null, marketUsd, gapPct: null, impactPct: null, error: /route/i.test(String(err)) ? "no route" : "quote failed" });
    }
  }
  return out;
}

export function exitPicks(rows: BalanceRow[]): ExitPick[] {
  const skip = new Set([USDC, "So11111111111111111111111111111111111111112", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
  return rows
    .filter((r) => !skip.has(r.address) && Number(r.balance) > 0 && Number(r.value_usd ?? 0) >= 1)
    .sort((a, b) => Number(b.value_usd ?? 0) - Number(a.value_usd ?? 0))
    .slice(0, 8)
    .map((r) => ({ mint: r.address, symbol: r.symbol || short(r.address), balance: Number(r.balance), decimals: r.decimals, priceUsd: r.price_usd ? Number(r.price_usd) : null, valueUsd: r.value_usd ? Number(r.value_usd) : null }));
}

// =============================== Protection policy ===============================

const FIELDS = {
  drop: { label: "Price drop from high", unit: "%", steps: [-5, 5], min: 5, max: 90 },
  liquidity: { label: "Liquidity withdrawn", unit: "%", steps: [-5, 5], min: 5, max: 90 },
  creator: { label: "Creator sales (24h)", unit: "$", steps: [0.5, 2], min: 1, max: 10_000_000 },
  cost: { label: "Exit cost vs market", unit: "%", steps: [-1, 1], min: 1, max: 90 },
} as const;
export type PolicyField = keyof typeof FIELDS;

export function adjustPolicy(p: Policy, field: PolicyField, dir: 0 | 1): Policy {
  const f = FIELDS[field];
  const step = f.steps[dir];
  const v = field === "creator" ? Math.round(p.creator * step) : p[field] + step;
  return { ...p, [field]: Math.min(f.max, Math.max(f.min, v)) };
}

const fmtField = (field: PolicyField, v: number) => (FIELDS[field].unit === "$" ? `$${v.toLocaleString("en-US")}` : `${v}%`);

export function policyScreen(saved: Policy & { custom: boolean }, draft: Policy | null): Screen {
  const p = draft ?? saved;
  const preset = (Object.entries(presets) as [keyof typeof presets, Policy][]).find(([, v]) => policyCode(v) === policyCode(p))?.[0];
  const lines = [
    crumbs("Monitoring", "Protection policy"),
    "",
    `🛡 <b>Protection policy</b>${draft ? " · <i>unsaved changes</i>" : ""}`,
    `Preset: <b>${preset ? preset[0].toUpperCase() + preset.slice(1) : "Custom"}</b>${!draft && !saved.custom ? " (default rules)" : ""}`,
    "",
    ...(Object.keys(FIELDS) as PolicyField[]).map((k) => `• ${FIELDS[k].label}: <b>${fmtField(k, p[k])}</b>`),
    "",
    "<i>The watcher checks these on every run (every 10 minutes). Each alert fires once per change, not repeatedly. Exit cost is quoted for one holding per wallet per run, rotating.</i>",
    "",
    "💬 You can also type it: <i>Alert me if liquidity drops 20%, the creator sells $5000, or exit costs 4%</i>",
  ];
  const rows: Button[][] = [
    (Object.keys(presets) as (keyof typeof presets)[]).map((k) => ({ text: (preset === k ? "• " : "") + k[0].toUpperCase() + k.slice(1), callback_data: `po:p:${k}` })),
    ...(Object.keys(FIELDS) as PolicyField[]).map((k) => [
      { text: `${FIELDS[k].label.split(" ")[0]} ${k === "creator" ? "÷2" : "−"}`, callback_data: `po:a:${k}:0` },
      { text: fmtField(k, p[k]), callback_data: "po:menu" },
      { text: `${k === "creator" ? "×2" : "+"}`, callback_data: `po:a:${k}:1` },
    ]),
  ];
  if (draft) rows.push([{ text: "✅ Save policy", callback_data: "po:save" }, { text: "↩️ Discard", callback_data: "po:menu:discard" }]);
  rows.push([{ text: "♻️ Reset to Balanced", callback_data: "po:reset" }, { text: "🚫 Turn off custom rules", callback_data: "po:off" }], [back("monitor"), HOME]);
  return { html: lines.join("\n"), buttons: rows };
}

export async function savedPolicy(chat: string): Promise<Policy & { custom: boolean }> {
  const p = await getPrefs(chat);
  const custom = p.liquidity !== undefined || p.creator !== undefined || p.cost !== undefined;
  return { drop: p.drop, liquidity: p.liquidity ?? presets.balanced.liquidity, creator: p.creator ?? presets.balanced.creator, cost: p.cost ?? presets.balanced.cost, custom };
}

/** "Alert me if…" → a validated draft and a confirmation screen (nothing is saved until confirmed). */
export async function policyFromText(chat: string, text: string): Promise<Screen | null> {
  const base = await savedPolicy(chat);
  const draft = requestedPolicy(text, base);
  if (!draft) return null;
  await setSession(chat, { policyDraft: draft });
  return policyScreen(base, draft);
}

// =============================== Replay ===============================

type Scenario = { mint: string; symbol: string; checkedAt: string; days: Day[] };
export const SCENARIOS = history as Scenario[];
export const REPLAY_DEFAULT = { i: 0, threshold: 20, stake: 1000, cost: 3, day: null as number | null };

export function replaySummary(s: NonNullable<Session["replay"]>) {
  const sc = SCENARIOS[s.i] ?? SCENARIOS[0];
  const frames = simulate(sc.days, s.threshold, s.stake, s.cost);
  const last = frames[frames.length - 1];
  const first = last.first;
  const cursor = s.day === null ? frames.length - 1 : Math.min(Math.max(0, s.day), frames.length - 1);
  let peak = 0;
  let maxDd = 0;
  for (const f of frames) {
    peak = Math.max(peak, f.hold);
    maxDd = Math.max(maxDd, peak ? (1 - f.hold / peak) * 100 : 0);
  }
  return { sc, frames, first, exitIndex: first >= 0 && first + 1 < frames.length ? first + 1 : -1, cursor, holdEnd: last.hold, exitEnd: last.exit, maxDd };
}

export function replayScreen(s: NonNullable<Session["replay"]>): Screen {
  const r = replaySummary(s);
  const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
  const f = r.frames[r.cursor];
  const lines = [
    crumbs("Replay", r.sc.symbol),
    "",
    `⏪ <b>Outpost Replay · ${esc(r.sc.symbol)}</b> <i>(hypothetical)</i>`,
    `${day(r.sc.days[0].t)} → ${day(r.sc.days[r.sc.days.length - 1].t)} · ${r.sc.days.length} daily closes · warn at <b>${s.threshold}%</b> off the high · start <b>$${s.stake.toLocaleString("en-US")}</b> · cost <b>${s.cost}%</b>`,
    "",
    r.first >= 0
      ? `🟠 Outpost would have warned on <b>${day(r.frames[r.first].t)}</b>, ${r.frames[r.first].loss.toFixed(0)}% below the high.${r.exitIndex >= 0 ? ` Hypothetical exit at the next close (${day(r.frames[r.exitIndex].t)}).` : " No later close to exit at."}`
      : `⚪️ The price never fell ${s.threshold}% from its high in this window, so no warning.`,
    "",
    `<pre>${esc(
      [
        `Held to the end   ${usd(r.holdEnd)}`,
        `Exited on warning ${r.exitEnd !== null ? usd(r.exitEnd) : "—"}`,
        `Difference        ${r.exitEnd !== null ? (r.exitEnd - r.holdEnd >= 0 ? "+" : "−") + usd(Math.abs(r.exitEnd - r.holdEnd)) : "—"}`,
        `Worst drawdown    ${r.maxDd.toFixed(0)}% (holding)`,
      ].join("\n"),
    )}</pre>`,
    `📍 Timeline: <b>${day(f.t)}</b> · close ${price(f.close)} · ${f.loss.toFixed(0)}% off the high · holding ${usd(f.hold)}${f.exit !== null ? ` · exited ${usd(f.exit)}` : ""}`,
    "",
    "<i>Hypothetical: real history, but no trade happened. Exits assume a fill at the next daily close minus your cost; intraday prices, slippage and fees beyond that aren't in the data.</i>",
  ];
  const thr = [10, 20, 30, 40].map((t) => ({ text: (t === s.threshold ? "• " : "") + `${t}%`, callback_data: `rp:t:${t}` }));
  const stake = [100, 1000, 10000].map((k) => ({ text: (k === s.stake ? "• " : "") + `$${k >= 1000 ? k / 1000 + "k" : k}`, callback_data: `rp:k:${k}` }));
  const cost = [1, 3, 5].map((c) => ({ text: (c === s.cost ? "• " : "") + `${c}% cost`, callback_data: `rp:c:${c}` }));
  return {
    html: lines.join("\n"),
    buttons: [
      [{ text: "⏮", callback_data: "rp:d:start" }, { text: "◀️ Day", callback_data: "rp:d:-1" }, { text: "Day ▶️", callback_data: "rp:d:1" }, { text: "⏭", callback_data: "rp:d:end" }],
      ...(r.first >= 0 ? [[{ text: "🟠 Jump to the warning", callback_data: "rp:d:warn" }]] : []),
      thr,
      [...stake, ...cost.slice(0, 1)],
      cost.slice(1),
      [{ text: "📈 Chart image", callback_data: "rp:img" }, { text: "🔁 Other scenario", callback_data: "rp:menu" }],
      [HOME],
    ],
  };
}

export function replayMenu(): Screen {
  return {
    html: [crumbs("Replay"), "", "⏪ <b>Outpost Replay</b>", "Rewind a real market move and see when Outpost would have warned, and what a hypothetical exit would have changed.", "", ...SCENARIOS.map((s, i) => `${i + 1}. <b>${esc(s.symbol)}</b> · ${s.days.length} days to ${new Date(s.days[s.days.length - 1].t * 1000).toISOString().slice(0, 10)}`)].join("\n"),
    buttons: [...SCENARIOS.map((s, i) => [{ text: `⏪ ${s.symbol}`, callback_data: `rp:s:${i}` }]), [HOME]],
  };
}

// =============================== Performance ===============================

export function performanceData(calls: Call[], days: number) {
  const since = Date.now() - days * 24 * hour;
  const rows = calls.filter((c) => c.at >= since);
  const warnings = rows.filter((c) => c.kind === "risk" && c.action !== "hold");
  const baseline = rows.filter((c) => c.kind === "drop");
  const w = scores(warnings);
  const b = scores(baseline);
  const measured = windows.map((h) => ({ h, measured: rows.filter((c) => c.samples[h]).length, pending: rows.filter((c) => !c.samples[h] && Date.now() - c.at < (h + 0.5) * hour).length }));
  return { rows, warnings, baseline, w, b, measured };
}

export function performanceScreen(calls: Call[], days: number): Screen {
  const d = performanceData(calls, days);
  const line = (label: string, s: ReturnType<typeof scores>) => (s.n ? `${label}: <b>${s.hits}/${s.n}</b> hits (${s.rate!.toFixed(0)}%)${s.meanWorst !== null ? ` · avg worst 24h move ${s.meanWorst.toFixed(1)}%` : ""}${s.lead !== null ? ` · first −10% after ${s.lead.toFixed(1)}h on average` : ""}` : `${label}: not enough completed alerts yet (0 measured at 24h)`);
  const recent = d.rows
    .slice()
    .sort((a, b) => b.at - a.at)
    .slice(0, 6)
    .map((c) => `• ${new Date(c.at).toISOString().slice(5, 16).replace("T", " ")} <b>${esc(c.symbol)}</b> ${ACTION_LABEL[c.action]} · ${windows.map((h) => `${h}h ${c.samples[h] ? pct(c.samples[h].change) : "…"}`).join(" · ")}`);
  return {
    html: [
      crumbs("Agent performance"),
      "",
      `📈 <b>Agent performance</b> · last ${days} days`,
      `${d.rows.length} alerts recorded · ${d.warnings.length} risk warnings · ${d.baseline.length} price-drop alerts`,
      "",
      line("🛡 Outpost warnings", d.w),
      line("📉 Baseline (price-drop alerts)", d.b),
      "",
      `Measured so far: ${d.measured.map((m) => `${m.h}h ${m.measured}`).join(" · ")} (pending: ${d.measured.map((m) => m.pending).join("/")})`,
      ...(recent.length ? ["", "<b>Latest alerts</b>", ...recent] : ["", "No alerts recorded in this period yet."]),
      "",
      "<i>How it's measured: each alert stores the price when it was sent; the watcher samples the price again 1, 6 and 24 hours later. A hit = the price was 10% or more lower 24 hours after the warning. Baseline = plain price-drop alerts, as a comparison group. Missing prices are left out. Small samples are noisy.</i>",
    ].join("\n"),
    buttons: [
      [1, 7, 30].map((n) => ({ text: (n === days ? "• " : "") + (n === 1 ? "24h" : `${n} days`), callback_data: `pf:${n}` })),
      [{ text: "📊 Chart image", callback_data: `pf:img:${days}` }, { text: "🌐 Full table", url: web("/performance") }],
      [HOME],
    ],
  };
}

// =============================== Forensics ===============================

export function forensicsScreen(mint: string, inv: Investigation): Screen {
  const lines = [crumbs("Research", "Wallet forensics"), "", `🕸 <b>Wallet forensics · ${esc(inv.symbol)}</b>`, `Creator and the largest non-pool holders, their recent funding and their sales on the main pool${inv.trades !== null ? ` (${inv.trades} recent trades checked)` : ""}.`, ""];
  inv.nodes.forEach((n, i) => {
    const sold = n.sales.reduce((s, t) => s + t.volumeUsd, 0);
    lines.push(
      `${i + 1}. <a href="${solscan(n.address)}">${short(n.address)}</a>${n.creator ? " · <b>creator</b>" : ""}${n.pct !== null ? ` · ${n.pct.toFixed(2)}% of supply` : ""}`,
      `   ${n.sales.length ? `sold ${usd(sold)} in ${n.sales.length} trade${n.sales.length > 1 ? "s" : ""}, last <a href="${solscan(n.sales[0].tx, "tx")}">${new Date(n.sales[0].at).toISOString().slice(5, 16).replace("T", " ")}</a>` : "no sales in the recent trades"}${n.funding === null ? " · funding: RPC unavailable" : n.funding.length ? ` · funded by ${n.funding.slice(0, 2).map((f) => `<a href="${solscan(f.tx, "tx")}">${short(f.source)}</a>`).join(", ")}` : " · no recent SOL funding seen"}`,
    );
  });
  lines.push("", "<b>Observed links</b>");
  if (!inv.links.length) lines.push("None found between these wallets in the data checked.");
  for (const l of inv.links) {
    const a = short(inv.nodes[l.i].address);
    const b = short(inv.nodes[l.j].address);
    if (l.direct) lines.push(`🔴 ${a} ↔ ${b}: direct SOL transfer (<a href="${solscan(l.direct, "tx")}">tx</a>)`);
    if (l.shared) lines.push(`🟠 ${a} ↔ ${b}: both funded by <a href="${solscan(l.shared)}">${short(l.shared)}</a>`);
    if (l.sale) lines.push(`🔵 ${a} ↔ ${b}: sold within 5 minutes of each other (<a href="${solscan(l.sale, "tx")}">tx</a>)`);
  }
  lines.push("", "<i>Only links seen in public transactions are shown. A shared funder or similar timing is correlation, not proof that one person controls both wallets. Only each wallet's last 3 transactions are checked for funding.</i>");
  return {
    html: lines.join("\n"),
    buttons: [
      [{ text: "🕸 Graph image", callback_data: `fo:img:${mint}` }],
      [
        { text: "👁 Watch token", callback_data: `t:${mint}` },
        { text: "🔎 Check risk", callback_data: `k:${mint}` },
        { text: "🖼 Report", callback_data: `rep:${mint}` },
      ],
      [back("research"), HOME],
    ],
  };
}

/** Investigations are cached for 10 minutes; they make many RPC calls. */
export async function cachedInvestigation(mint: string): Promise<Investigation> {
  const hit = await getJson<Investigation>(`fo:${mint}`).catch(() => null);
  if (hit) return hit;
  const inv = await investigate(mint);
  await setJson(`fo:${mint}`, inv, 600).catch(() => {});
  return inv;
}

// =============================== Monitoring status / history ===============================

export async function statusScreen(chat: string): Promise<Screen> {
  const [sub, tw, prefs, runs, scoutSubs] = await Promise.all([
    getJson<{ wallets: string[] }>(`sub:${chat}`),
    getTokenWatch(chat),
    getPrefs(chat),
    listJson<RunLog>("runs", 1).catch(() => []),
    smembers("scout:subs").catch(() => [] as string[]),
  ]);
  const last = runs[0];
  const ago = last ? Math.round((Date.now() - Date.parse(last.at)) / 60000) : null;
  return {
    html: [
      crumbs("Monitoring", "Status"),
      "",
      "🩺 <b>Monitoring status</b>",
      `• Watching <b>${sub?.wallets.length ?? 0}</b> wallet(s) and <b>${tw.mints.length}</b> token(s)`,
      `• Price-drop alert at <b>${prefs.drop}%</b>${prefs.liquidity ? ` · liquidity ${prefs.liquidity}% · creator $${prefs.creator} · exit cost ${prefs.cost}%` : " · standard risk rules"}`,
      `• Morning digest: <b>${prefs.digest ? `on, ${String(prefs.digestHourUtc).padStart(2, "0")}:00 UTC` : "off"}</b> · new-pool brief: <b>${scoutSubs.includes(chat) ? "on" : "off"}</b>`,
      last ? `• Last watcher run: <b>${ago} min ago</b> (${esc(last.source)}, ${last.wallets} wallets, ${last.errors} errors)` : "• No watcher run recorded yet",
    ].join("\n"),
    buttons: [[{ text: "🛡 Policy", callback_data: "po:menu" }, { text: "🗂 Alert history", callback_data: "hist" }], [{ text: "🌐 Public activity log", url: web("/activity") }], [back("monitor"), HOME]],
  };
}

export type HistoryEntry = { at: string; symbol: string; mint: string; kind: string; title: string };
export async function historyScreen(chat: string): Promise<Screen> {
  const rows = await listJson<HistoryEntry>(`hist:${chat}`, 10).catch(() => []);
  return {
    html: [crumbs("Monitoring", "Alert history"), "", "🗂 <b>Your recent alerts</b>", ...(rows.length ? rows.map((r) => `• ${r.at.slice(5, 16).replace("T", " ")} <b>${esc(r.symbol)}</b>: ${esc(r.title)}`) : ["Nothing yet. Alerts you receive from now on are listed here."])].join("\n"),
    buttons: [...rows.slice(0, 4).map((r) => [{ text: `🔎 ${r.symbol}`.slice(0, 30), callback_data: `k:${r.mint}` }, { text: "🖼 Report", callback_data: `rep:${r.mint}` }]), [back("monitor"), HOME]],
  };
}

// =============================== Images ===============================

/** The public report image for a token: only public market and on-chain data, never chat or wallet details. */
export async function buildReport(mint: string) {
  const p = await tokenProfile(mint);
  const ex = await explainMove(p.risk).catch(() => null);
  const v = await agentVerdict(p.risk, ex);
  const m = p.market;
  const tone = (bad: boolean, warn: boolean) => (bad ? "bad" : warn ? "warn" : "good") as "bad" | "warn" | "good";
  const link = web(`/token?mint=${mint}`);
  const qr = await QRCode.toDataURL(link, { margin: 1, width: 440, color: { dark: "#151411", light: "#ffffff" } });
  const creatorSold = p.risk.facts.creatorSales24h;
  const stats = [
    ...(m.priceUsd !== null ? [{ label: "Price", value: price(m.priceUsd), tone: tone((p.history.change.d1 ?? 0) <= -15, (p.history.change.d1 ?? 0) < 0) }] : []),
    ...(m.liquidityUsd !== null ? [{ label: "Liquidity", value: usd(m.liquidityUsd), tone: tone(m.liquidityUsd < 20_000, m.liquidityUsd < 100_000) }] : []),
    ...(p.holders.top10Pct !== null ? [{ label: "Top 10 hold", value: `${p.holders.top10Pct.toFixed(1)}%`, tone: tone(p.holders.top10Pct >= 50, p.holders.top10Pct >= 30) }] : []),
    ...(p.history.fromPeakPct !== null ? [{ label: "From peak", value: `${p.history.fromPeakPct.toFixed(0)}%`, tone: tone(p.history.fromPeakPct <= -70, p.history.fromPeakPct <= -40) }] : []),
    ...(p.holders.count !== null ? [{ label: "Holders", value: p.holders.count.toLocaleString("en-US") }] : []),
    { label: "Creator sold 24h", value: creatorSold ? usd(creatorSold) : creatorSold === 0 ? "$0" : "n/a", tone: tone((creatorSold ?? 0) >= 1000, (creatorSold ?? 0) > 0) },
  ];
  const png = await reportCard({
    symbol: p.symbol,
    name: p.name,
    mint,
    action: v.action,
    reason: v.reason,
    stats,
    warnings: p.risk.signals.slice(0, 4).map((s) => `${s.title}: ${s.detail}`),
    qr,
    at: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
  });
  return { png, p, v, link };
}

export async function sendReport(chat: string, mint: string) {
  await uploading(chat);
  const { png, p, v, link } = await buildReport(mint);
  await sendPng(chat, png, `🖼 <b>${esc(p.symbol)}</b> · ${ACTION_LABEL[v.action]}\n${esc(v.reason)}\n\n<a href="${link}">Live report</a> · Data by CoinGecko API · Not financial advice`, [
    [
      { text: "🔄 Refresh", callback_data: `rep:${mint}` },
      { text: "🔎 Check token", callback_data: `k:${mint}` },
    ],
    [{ text: "📤 Share report", url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`${p.symbol} on Outpost: ${ACTION_LABEL[v.action].replace(/^\S+\s/, "")}`)}` }],
  ], `outpost-${p.symbol}.png`);
}

export async function sendReplayChart(chat: string, s: NonNullable<Session["replay"]>) {
  await uploading(chat);
  const r = replaySummary(s);
  const png = await replayChart({ symbol: r.sc.symbol, closes: r.sc.days, warnIndex: r.first, exitIndex: r.exitIndex, threshold: s.threshold, holdValue: r.holdEnd, exitValue: r.exitEnd, stake: s.stake, cursor: s.day });
  await sendPng(chat, png, `⏪ <b>${esc(r.sc.symbol)}</b> replay · warn at ${s.threshold}% · <i>hypothetical</i>`, [[{ text: "⏪ Back to the replay", callback_data: "rp:show" }, HOME]]);
}

export async function sendPerformanceChart(chat: string, days: number) {
  await uploading(chat);
  const calls = (await readCalls().catch(() => [])).map((x) => x.call);
  const d = performanceData(calls, days);
  const g = (label: string, s: ReturnType<typeof scores>) => ({ label, n: s.n, hits: s.hits, rate: s.rate, meanWorst: s.meanWorst });
  const png = await performanceChart({ period: days === 1 ? "Last 24 hours" : `Last ${days} days`, groups: [g("Outpost warnings", d.w), g("Baseline: price-drop alerts", d.b)], windows: d.measured });
  await sendPng(chat, png, `📈 Agent performance · ${d.rows.length} alerts in the period · <a href="${web("/performance")}">full table</a>`, [[{ text: "⬅️ Back", callback_data: `pf:${days}` }, HOME]]);
}

export async function sendForensicsGraph(chat: string, mint: string) {
  await uploading(chat);
  const inv = await cachedInvestigation(mint);
  const png = await forensicsGraph({
    symbol: inv.symbol,
    nodes: inv.nodes.map((n) => ({ label: short(n.address), sub: n.creator ? "creator" : n.pct !== null ? `${n.pct.toFixed(1)}% of supply` : "holder", creator: n.creator, sold: n.sales.length > 0 })),
    edges: inv.links.flatMap((l) => [...(l.direct ? [{ i: l.i, j: l.j, kind: "direct" as const }] : []), ...(l.shared ? [{ i: l.i, j: l.j, kind: "funding" as const }] : []), ...(l.sale ? [{ i: l.i, j: l.j, kind: "timing" as const }] : [])]),
  });
  await sendPng(chat, png, `🕸 <b>${esc(inv.symbol)}</b> wallet connections · links show correlation, not proof of common ownership`, [[{ text: "⬅️ Details", callback_data: `fo:${mint}` }, HOME]]);
}

export { show, getSession, setSession };
