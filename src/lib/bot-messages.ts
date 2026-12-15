// Telegram messages for the bot's full reports: a whole wallet, or one token
// checked before buying. Pure formatting (no I/O), so it can be tested offline.

import { SEVERITY_RANK, type Severity, type TokenRisk, type WalletScan } from "./types";
import type { TokenProfile } from "./token-profile";
import { multipleText } from "./sizing";
import type { Button } from "./telegram";

const MAX_CHARS = 3800; // Telegram's limit is 4096; leave room for the footer.

export const LEVEL: Record<Severity, { icon: string; label: string }> = {
  critical: { icon: "🔴", label: "Get out" },
  high: { icon: "🟠", label: "High risk" },
  medium: { icon: "🟡", label: "Watch" },
  low: { icon: "🟢", label: "No red flags" },
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const usd = (n: number) => (Math.abs(n) >= 1000 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(2)}`);
const price = (n: number) => (n >= 1 ? `$${n.toFixed(2)}` : n >= 0.01 ? `$${n.toFixed(4)}` : `$${n.toPrecision(3)}`);
const pct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(Math.abs(n) < 10 ? 1 : 0)}%`;
export const short = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);

function signalLines(t: TokenRisk, max = 3) {
  return t.signals.slice(0, max).map((s) => `   • <b>${esc(s.title)}</b>: ${esc(s.detail)}`);
}

function evidenceLine(t: TokenRisk) {
  const links = t.signals
    .flatMap((s) => s.evidence)
    .filter((e, i, all) => e.href && all.findIndex((x) => x.href === e.href) === i)
    .slice(0, 3)
    .map((e) => `<a href="${e.href}">${esc(e.label)}</a>`);
  return links.length ? `   Evidence: ${links.join(" · ")}` : "";
}

/** Full wallet report: every risky token with its reasons, safe ones grouped. */
export function walletReport(
  scan: WalletScan,
  appUrl: string,
  watching: boolean,
  cleanup?: { approvals: number; empty: number; reclaimLamports: number } | null,
): { html: string; buttons: Button[][] } {
  const risky = scan.tokens.filter((t) => t.signals.length > 0);
  const clean = scan.tokens.filter((t) => t.signals.length === 0);
  const urgent = scan.tokens.filter((t) => SEVERITY_RANK[t.level] >= SEVERITY_RANK.high);

  const head = [
    `📋 <b>Wallet ${short(scan.wallet)}</b>`,
    `Worth ${usd(scan.totalValueUsd)} · ${scan.tokens.length} tokens checked` + (scan.atRiskValueUsd > 0 ? ` · <b>${usd(scan.atRiskValueUsd)} in risky tokens</b>` : ""),
    urgent.length ? `⚠️ ${urgent.length} token${urgent.length > 1 ? "s need" : " needs"} action now.` : "✅ No token needs urgent action right now.",
  ].join("\n");

  let html = head;
  let left = 0;
  for (const [i, t] of risky.entries()) {
    const block = "\n" + [`${LEVEL[t.level].icon} <b>${esc(t.symbol)}</b> · ${LEVEL[t.level].label} · ${usd(t.valueUsd)}`, ...signalLines(t), evidenceLine(t)].filter(Boolean).join("\n");
    if (html.length + block.length > MAX_CHARS) {
      left = risky.length - i;
      break;
    }
    html += "\n" + block;
  }
  if (left) html += `\n\n…and ${left} more in the full report.`;
  if (clean.length) {
    const names = clean.slice(0, 12).map((t) => esc(t.symbol)).join(", ") + (clean.length > 12 ? ` +${clean.length - 12} more` : "");
    const line = `\n\n🟢 <b>No red flags</b>: ${names} (${usd(clean.reduce((s, t) => s + t.valueUsd, 0))})`;
    if (html.length + line.length <= MAX_CHARS + 200) html += line;
  }
  if (scan.skipped.length) html += `\n<i>Not scanned: ${esc(scan.skipped.map((s) => s.symbol).slice(0, 6).join(", "))} (SOL and stablecoins).</i>`;
  if (!scan.tokens.length) html += "\n\nNo tokens to check here besides SOL and stablecoins.";
  if (cleanup && (cleanup.approvals || cleanup.empty)) {
    const bits = [cleanup.approvals ? `⚠️ <b>${cleanup.approvals} approval${cleanup.approvals > 1 ? "s" : ""}</b> let another address spend your tokens` : "", cleanup.empty ? `${cleanup.empty} empty token accounts hold ${(cleanup.reclaimLamports / 1e9).toFixed(4)} SOL you can get back` : ""].filter(Boolean);
    html += `\n\n🧹 ${bits.join("; ")}.`;
  }

  const buttons: Button[][] = [];
  buttons.push([
    watching ? { text: "🔕 Stop watching", callback_data: `u:${scan.wallet}` } : { text: "🔔 Watch this wallet", callback_data: `w:${scan.wallet}` },
    ...(appUrl ? [{ text: "Open full report", url: `${appUrl}/?wallet=${scan.wallet}` }] : []),
  ]);
  if (appUrl && cleanup && (cleanup.approvals || cleanup.empty)) buttons.push([{ text: "🧹 Clean up wallet", url: `${appUrl}/cleanup?wallet=${scan.wallet}` }]);
  if (appUrl) {
    for (const t of urgent.slice(0, 3)) buttons.push([{ text: `Sell ${t.symbol} → USDC`, url: `${appUrl}/exit?mint=${t.mint}&wallet=${scan.wallet}` }]);
  }
  return { html, buttons };
}

/** One token, checked on its own (e.g. before buying). */
const big = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`);
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "?");
const ageText = (d: number) => (d < 1 ? `${Math.max(1, Math.round(d * 24))} hours` : d < 60 ? `${Math.round(d)} days` : d < 730 ? `${Math.round(d / 30)} months` : `${(d / 365).toFixed(1)} years`);

/** The token's story from CoinGecko, as short Telegram lines. */
export function historyLines(p: TokenProfile): string[] {
  const h = p.history;
  const out: string[] = ["<b>History</b>"];
  if (h.ageDays !== null)
    out.push(
      `📅 First traded ${ageText(h.ageDays)} ago (${day(h.firstSeen)})` +
        (h.launchpad ? (h.launchpad.graduated ? `, left its launchpad ${day(h.launchpad.graduatedAt)}` : `, still on its launchpad (${Math.round(h.launchpad.progressPct ?? 0)}%)`) : ""),
    );
  if (h.ran) out.push(`🚀 Since its first trade (${price(h.ran.firstPrice)}): <b>${multipleText(h.ran.multiple)}</b>`);
  if (h.peak && h.fromPeakPct !== null) out.push(`🏔 Peak ${price(h.peak.priceUsd)} on ${day(h.peak.date)}: now <b>${pct(h.fromPeakPct)}</b> from it`);
  const ch = [h.change.d1 !== null ? `24h ${pct(h.change.d1)}` : "", h.change.d7 !== null ? `7d ${pct(h.change.d7)}` : "", h.change.d30 !== null ? `30d ${pct(h.change.d30)}` : ""].filter(Boolean);
  if (ch.length) out.push(`📈 ${ch.join(" · ")}`);
  if (h.biggestDay) out.push(`💥 Worst day: ${pct(h.biggestDay.changePct)} on ${day(h.biggestDay.date)}`);
  const m = p.market;
  const mk = [m.marketCapUsd ? `Market cap ${big(m.marketCapUsd)}` : "", m.volume24hUsd ? `24h volume ${big(m.volume24hUsd)}` : "", p.about.marketCapRank ? `rank #${p.about.marketCapRank}` : ""].filter(Boolean);
  if (mk.length) out.push(`💰 ${mk.join(" · ")}`);
  if (m.maxPositionUsd !== null)
    out.push(
      `📏 Suggested max position: <b>${m.maxPositionCapped ? "at least " : "about "}${big(m.maxPositionUsd)}</b>. Above that, selling in one go costs over 2% more than normal fees (from live Jupiter quotes)`,
    );
  if (p.topTradersProfitUsd && p.topTradersProfitUsd > 1000)
    out.push(`🤑 Top 10 traders already took ${big(p.topTradersProfitUsd)} profit${p.traders.some((t) => t.isCreator) ? " (the creator is one of them)" : ""}`);
  if (p.about.gtScore !== null) out.push(`🦎 GeckoTerminal score ${Math.round(p.about.gtScore)}/100`);
  const socials = [
    p.about.twitter ? `<a href="https://x.com/${encodeURIComponent(p.about.twitter)}">X</a>` : "",
    p.about.telegram ? `<a href="https://t.me/${encodeURIComponent(p.about.telegram)}">Telegram</a>` : "",
    p.about.coingeckoId ? `<a href="https://www.coingecko.com/en/coins/${encodeURIComponent(p.about.coingeckoId)}">CoinGecko</a>` : "",
  ].filter(Boolean);
  out.push(socials.length ? `🔗 ${socials.join(" · ")}` : "🔗 No website or socials listed");
  return out;
}

export function tokenReport(
  t: TokenRisk,
  explanation: string[] = [],
  extra?: { history: string[]; priceUsd: number | null; fullUrl: string | null },
): { html: string; buttons: Button[][] } {
  const f = t.facts;
  const lines = [`🔎 <b>${esc(t.symbol)}</b>${t.name && t.name !== t.symbol ? ` (${esc(t.name)})` : ""}`, `${LEVEL[t.level].icon} <b>${LEVEL[t.level].label}</b>`, ""];
  const market: string[] = [];
  const priceNow = t.priceUsd ?? extra?.priceUsd ?? null;
  if (priceNow) market.push(`Price ${price(priceNow)}`);
  if (f.priceChange) market.push(`1h ${pct(f.priceChange.h1)}`, `24h ${pct(f.priceChange.h24)}`);
  if (market.length) lines.push(market.join(" · "));
  if (f.liquidityUsd !== null) lines.push(`Liquidity ${usd(f.liquidityUsd)}` + (f.lockedLiquidityPct !== null ? ` (${Math.round(f.lockedLiquidityPct)}% locked)` : ""));
  if (f.holders !== null)
    lines.push(
      `Holders ${f.holders.toLocaleString("en-US")}` +
        (f.holdersChange24hPct !== null ? ` · 24h ${pct(f.holdersChange24hPct)}` : "") +
        (f.holdersChange7dPct !== null ? ` · 7d ${pct(f.holdersChange7dPct)}` : ""),
    );
  if (f.top10Pct !== null) lines.push(`Top 10 wallets own ${f.top10Pct.toFixed(0)}%`);
  if (f.creator) lines.push(`Creator <code>${short(f.creator)}</code>` + (f.creatorHoldingPct !== null ? ` holds ${f.creatorHoldingPct.toFixed(1)}%${f.creatorHoldingSource === "solana" ? " (on-chain)" : ""}` : ""));

  if (extra?.history.length) lines.push("", ...extra.history);
  lines.push("");
  if (t.signals.length) {
    lines.push("<b>Warnings</b>");
    for (const s of t.signals.slice(0, 8)) lines.push(`${LEVEL[s.severity].icon} <b>${esc(s.title)}</b>: ${esc(s.detail)}`);
    const ev = evidenceLine(t).trim();
    if (ev) lines.push(ev);
  } else {
    lines.push("None of the checks found a problem right now (creator selling, holders leaving, unlocked liquidity, freeze or mint powers, concentration, sell pressure). Always check again before buying more.");
  }
  if (explanation.length) lines.push("", ...explanation);
  if (t.error) lines.push(`<i>${esc(t.error)}</i>`);

  const buttons: Button[][] = [];
  if (extra?.fullUrl) buttons.push([{ text: "📊 Full history and charts", url: extra.fullUrl }]);
  if (f.mainPool) buttons.push([{ text: `Chart: ${f.mainPool.name}`.slice(0, 60), url: `https://www.geckoterminal.com/solana/pools/${f.mainPool.address}` }]);
  return { html: lines.join("\n").replace(/\n{3,}/g, "\n\n").slice(0, 4000), buttons };
}

const FIONA = "B34nXKzCgsJb9ChLuSHPRpXLE3WFSWyeT8Cqkzzmpump";
const TRADER = "DuEVXPCXvxKb66UMzqgNom4hxxXgU38SSzvrHgTEFvVn";

/** The /start and /menu message: one line of what it does, then buttons for everything. */
export function welcomeMenu(appUrl: string): { html: string; buttons: Button[][] } {
  const html = [
    "🛡 <b>Exit Sentinel</b>",
    "I watch the Solana tokens you hold and tell you when to get out, with the evidence.",
    "",
    "Paste any <b>token</b> to check it before you buy, or any <b>wallet</b> for a risk report on everything in it.",
    "",
    "<i>Read-only: I never ask for keys. Data by CoinGecko API.</i>",
  ].join("\n");
  const buttons: Button[][] = [
    [
      { text: "🔎 Check a token", callback_data: "m:check" },
      { text: "📋 Scan a wallet", callback_data: "m:wallet" },
    ],
    [
      { text: "👁 My tokens", callback_data: "m:tokens" },
      { text: "🔔 My wallets", callback_data: "m:list" },
    ],
    [
      { text: "⚙️ Alert settings", callback_data: "m:settings" },
      { text: "❓ Help", callback_data: "m:help" },
    ],
  ];
  if (appUrl)
    buttons.push([
      { text: "🌐 Website", url: appUrl },
      { text: "📊 Live activity", url: `${appUrl}/activity` },
    ]);
  return { html, buttons };
}

export const CHECK_PROMPT = {
  html: "🔎 <b>Check a token before you buy</b>\nPaste its address (the contract) here. I'll show its history from CoinGecko (launch, peak and fall, who already took profit) and every warning sign, including traps read straight from Solana.",
  buttons: [[{ text: "Try an example: FIONA", callback_data: `k:${FIONA}` }]] as Button[][],
};

export const WALLET_PROMPT = {
  html: "📋 <b>Scan a wallet</b>\nPaste any Solana wallet address. Every token in it gets a verdict with the evidence, then you can tap 🔔 to have me watch it.",
  buttons: [[{ text: "Try an example: a meme-coin trader", callback_data: `r:${TRADER}` }]] as Button[][],
};

/** Alert settings with tap-to-change buttons. */
export function settingsMenu(p: { drop: number; digest: boolean; digestHourUtc: number }): { html: string; buttons: Button[][] } {
  const hour = `${String(p.digestHourUtc).padStart(2, "0")}:00 UTC`;
  const html = [
    "⚙️ <b>Alert settings</b>",
    "",
    `📉 Price-drop alert: when a token falls <b>${p.drop}%</b> from its high`,
    `☀️ Morning digest: <b>${p.digest ? `on, at ${hour}` : "off"}</b>`,
    "",
    "<i>Risk alerts (creator selling, liquidity pulled, holders leaving, new traps) and arrivals are always on.</i>",
  ].join("\n");
  const mark = (n: number) => (p.drop === n ? `✅ ${n}%` : `${n}%`);
  return {
    html,
    buttons: [
      [
        { text: mark(10), callback_data: "s:d10" },
        { text: mark(20), callback_data: "s:d20" },
        { text: mark(30), callback_data: "s:d30" },
        { text: mark(50), callback_data: "s:d50" },
      ],
      [p.digest ? { text: "☀️ Turn digest off", callback_data: "s:off" } : { text: "☀️ Turn digest on", callback_data: "s:on" }],
      [{ text: "⬅️ Menu", callback_data: "m:menu" }],
    ],
  };
}

export const HELP = [
  "<b>Exit Sentinel</b> warns you before a token in your wallet turns into a loss.",
  "",
  "• <b>Paste a wallet address</b> for a full risk report on every token in it, then tap 🔔 to get alerts: when a token turns dangerous, and when anyone sends the wallet tokens, NFTs or SOL (with a warning if it looks like a scam airdrop).",
  "• <b>Watch any token</b>, even one you don't hold: tap 👁 under its report and I'll alert you if it turns dangerous.",
  "• <b>Paste a token address</b> to check it before you buy: its history (age, peak and fall, who already took profit), and whether the creator is selling, holders are leaving or the liquidity can be pulled.",
  "",
  "/menu: all options as buttons",
  "/status: check my watched wallets now",
  "/list: wallets I'm watching",
  "/tokens: tokens I'm watching (tap one for its report)",
  "/drop 30: alert me when a token falls 30% from its high (default 20%)",
  "/digest: morning summary on/off, or /digest 6 to set the hour (UTC)",
  "/stop: stop all alerts",
  "",
  "<i>Read-only. I never ask for keys or signatures. Data by CoinGecko API.</i>",
].join("\n");
