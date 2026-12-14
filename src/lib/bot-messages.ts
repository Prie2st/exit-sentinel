// Telegram messages for the bot's full reports: a whole wallet, or one token
// checked before buying. Pure formatting (no I/O), so it can be tested offline.

import { SEVERITY_RANK, type Severity, type TokenRisk, type WalletScan } from "./types";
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
    .filter((e) => e.href)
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
export function tokenReport(t: TokenRisk, explanation: string[] = []): { html: string; buttons: Button[][] } {
  const f = t.facts;
  const lines = [`🔎 <b>${esc(t.symbol)}</b>${t.name && t.name !== t.symbol ? ` (${esc(t.name)})` : ""}`, `${LEVEL[t.level].icon} <b>${LEVEL[t.level].label}</b>`, ""];
  const market: string[] = [];
  if (t.priceUsd) market.push(`Price ${price(t.priceUsd)}`);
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
  if (f.creator) lines.push(`Creator <code>${short(f.creator)}</code>` + (f.creatorHoldingPct !== null ? ` holds ${f.creatorHoldingPct.toFixed(1)}%` : ""));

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
  if (f.mainPool) buttons.push([{ text: `Chart: ${f.mainPool.name}`.slice(0, 60), url: `https://www.geckoterminal.com/solana/pools/${f.mainPool.address}` }]);
  return { html: lines.join("\n").replace(/\n{3,}/g, "\n\n").slice(0, 4000), buttons };
}

export const HELP = [
  "<b>Exit Sentinel</b> warns you before a token in your wallet turns into a loss.",
  "",
  "• <b>Paste a wallet address</b> for a full risk report on every token in it, then tap 🔔 to get alerts: when a token turns dangerous, and when anyone sends the wallet tokens, NFTs or SOL (with a warning if it looks like a scam airdrop).",
  "• <b>Paste a token address</b> to check a token before you buy: is the creator selling, are holders leaving, can the liquidity be pulled?",
  "",
  "/status: check my watched wallets now",
  "/list: wallets I'm watching",
  "/drop 30: alert me when a token falls 30% from its high (default 20%)",
  "/digest: morning summary on/off, or /digest 6 to set the hour (UTC)",
  "/stop: stop all alerts",
  "",
  "<i>Read-only. I never ask for keys or signatures. Data by CoinGecko API.</i>",
].join("\n");
