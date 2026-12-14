// Turns scans into alerts. The rule: only tell people about something NEW and
// serious, never repeat the same warning, and always include the evidence and a
// way out.
//
// A token triggers an alert when, since the last check:
//   - a high or critical signal appears that wasn't there before, or
//   - its liquidity fell 30%+ (works on every DEX, from our own snapshots), or
//   - its holder count fell 5%+.
// Separately, anything someone else sends to the wallet (SOL, tokens, NFTs) is
// reported, with a warning when it looks like a scam airdrop.

import "server-only";
import { explainMove, explanationLines } from "./explain";
import { findIncoming, incomingMessage, type SnapshotWithTime } from "./incoming";
import { scanWallet } from "./risk";
import { snapshot, type Snapshot } from "./solana";
import { getJson, setJson, smembers, type SeenToken, type Sub } from "./store";
import { esc, send } from "./telegram";
import { SEVERITY_RANK, type TokenRisk } from "./types";

const APP_URL = (process.env.APP_URL || "").replace(/\/$/, "");
const usd = (n: number) => (Math.abs(n) >= 1000 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(2)}`);
const short = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);

type Finding = { token: TokenRisk; lines: string[] };

export function diff(tokens: TokenRisk[], seen: Record<string, SeenToken> | null): { findings: Finding[]; next: Record<string, SeenToken> } {
  const next: Record<string, SeenToken> = {};
  const findings: Finding[] = [];
  for (const t of tokens) {
    const prev = seen?.[t.mint];
    const serious = t.signals.filter((s) => SEVERITY_RANK[s.severity] >= SEVERITY_RANK.high);
    next[t.mint] = { signals: serious.map((s) => s.id), liquidityUsd: t.facts.liquidityUsd, holders: t.facts.holders };
    // First time we see a wallet: record a baseline, and report only what's already critical.
    const fresh = prev ? serious.filter((s) => !prev.signals.includes(s.id)) : serious.filter((s) => s.severity === "critical");
    const lines = fresh.map((s) => `• <b>${esc(s.title)}</b>: ${esc(s.detail)}`);
    if (prev?.liquidityUsd && t.facts.liquidityUsd !== null) {
      const drop = (prev.liquidityUsd - t.facts.liquidityUsd) / prev.liquidityUsd;
      if (drop >= 0.3) lines.push(`• <b>Liquidity was pulled</b>: down ${(drop * 100).toFixed(0)}% since the last check, from ${usd(prev.liquidityUsd)} to ${usd(t.facts.liquidityUsd)}.`);
    }
    if (prev?.holders && t.facts.holders !== null) {
      const drop = (prev.holders - t.facts.holders) / prev.holders;
      if (drop >= 0.05) lines.push(`• <b>Holders are leaving fast</b>: ${prev.holders.toLocaleString("en-US")} → ${t.facts.holders.toLocaleString("en-US")} since the last check.`);
    }
    if (lines.length) findings.push({ token: t, lines });
  }
  return { findings, next };
}

export function alertMessage(wallet: string, f: Finding, explanation: string[] = []) {
  const t = f.token;
  const exit = APP_URL ? `\n<a href="${APP_URL}/exit?mint=${t.mint}&wallet=${wallet}">Exit to USDC →</a>` : "";
  const evidence = t.signals
    .flatMap((s) => s.evidence)
    .filter((e) => e.href)
    .slice(0, 3)
    .map((e) => `<a href="${e.href}">${esc(e.label)}</a>`)
    .join(" · ");
  return [
    `⚠️ <b>${esc(t.symbol)}</b> in ${short(wallet)} (you hold ${usd(t.valueUsd)})`,
    ...f.lines,
    ...explanation,
    evidence ? `Evidence: ${evidence}` : "",
    exit,
  ]
    .filter(Boolean)
    .join("\n");
}

export function summaryMessage(wallet: string, tokens: TokenRisk[], total: number) {
  const bad = tokens.filter((t) => SEVERITY_RANK[t.level] >= SEVERITY_RANK.high);
  const head = `👀 Watching <b>${short(wallet)}</b> (${usd(total)}, ${tokens.length} tokens checked).`;
  if (!bad.length) return `${head}\nNo token needs urgent action right now. I'll message you when that changes.`;
  return [
    head,
    `${bad.length} need attention now:`,
    ...bad.slice(0, 6).map((t) => `• <b>${esc(t.symbol)}</b> (${usd(t.valueUsd)}): ${esc(t.signals[0]?.title ?? "")}`),
    APP_URL ? `<a href="${APP_URL}/?wallet=${wallet}">See the full report →</a>` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Record what a wallet holds now, so only later arrivals are reported. */
export async function baselineHoldings(chat: string, wallet: string) {
  const now = await snapshot(wallet);
  await setJson(`hold:${chat}:${wallet}`, { ...now, takenAt: Date.now() });
}

/** One background run: check every watched wallet and send only new findings. */
export async function runWatch(budgetMs = 50_000) {
  const t0 = Date.now();
  const chats = await smembers("subs");
  let checked = 0;
  let sent = 0;
  const scanned = new Map<string, Awaited<ReturnType<typeof scanWallet>>>();
  const snaps = new Map<string, Snapshot>();
  for (const chat of chats) {
    if (Date.now() - t0 > budgetMs) break;
    const sub = await getJson<Sub>(`sub:${chat}`);
    for (const wallet of sub?.wallets ?? []) {
      if (Date.now() - t0 > budgetMs) break;
      try {
        const scan = scanned.get(wallet) ?? (await scanWallet(wallet));
        scanned.set(wallet, scan);
        const key = `seen:${chat}:${wallet}`;
        const { findings, next } = diff(scan.tokens, await getJson<Record<string, SeenToken>>(key));
        for (const f of findings) {
          const ex = await explainMove(f.token).catch(() => null);
          await send(chat, alertMessage(wallet, f, ex ? explanationLines(ex) : []));
          sent++;
        }
        await setJson(key, next);
        checked++;
      } catch (err) {
        console.error("watch failed", chat, wallet, err);
      }
      // Anything someone else sent to the wallet since the last check.
      try {
        const now = snaps.get(wallet) ?? (await snapshot(wallet));
        snaps.set(wallet, now);
        const holdKey = `hold:${chat}:${wallet}`;
        const prev = await getJson<SnapshotWithTime>(holdKey);
        if (prev) {
          const receipts = await findIncoming(wallet, prev, now);
          if (receipts.length) {
            await send(chat, incomingMessage(wallet, receipts));
            sent++;
          }
        }
        await setJson(holdKey, { ...now, takenAt: Date.now() });
      } catch (err) {
        console.error("incoming check failed", chat, wallet, err);
      }
    }
  }
  return { chats: chats.length, checked, sent, ms: Date.now() - t0 };
}
