// Turns scans into alerts. The rule: only tell people about something NEW and
// serious, never repeat the same warning, and always include the evidence and a
// way out.
//
// A token triggers an alert when, since the last check:
//   - a high or critical signal appears that wasn't there before, or
//   - its liquidity fell 30%+ (works on every DEX, from our own snapshots), or
//   - its holder count fell 5%+, or
//   - its price fell past the chat's drop alert (default 20%) from its high since watching began.
// Separately, anything someone else sends to the wallet (SOL, tokens, NFTs) is
// reported, with a warning when it looks like a scam airdrop. Once a day each chat
// gets a short morning digest, and every run is written to a public activity log.
// Tokens a chat watches without holding them get the same risk and price-drop alerts.

import "server-only";
import { recordCall, type Prefs } from "./store";
import { priceCheck } from "./price-check";
import { measure } from "./measure";
import { APP_URL } from "@/lib/app-url";
import { explainMove, explanationLines } from "./explain";
import { findIncoming, incomingMessage, type SnapshotWithTime } from "./incoming";
import { tokenPrices } from "./coingecko";
import { scanToken, scanWallet } from "./risk";
import { snapshot, type Snapshot } from "./solana";
import { DEFAULT_PREFS, getJson, getPrefs, getTokenWatch, pushCapped, setJson, smembers, type EventLog, type RunLog, type SeenToken, type Sub } from "./store";
import { esc, send } from "./telegram";
import { SEVERITY_RANK, type TokenRisk, type WalletScan } from "./types";
import { ACTION_LABEL, agentVerdict, rulesVerdict, type Verdict } from "./verdict";
import { cachedScout, scoutMessage } from "./scout";
import type { Button } from "./telegram";

/** Actions under every alert. Exit opens the website's signing flow for wallet alerts. */
export function alertButtons(mint: string, wallet?: string): Button[][] {
  return [
    [
      { text: "🔎 Check token", callback_data: `k:${mint}` },
      wallet && APP_URL ? { text: "🚪 Exit options", url: `${APP_URL}/exit?mint=${mint}&wallet=${wallet}` } : { text: "🚪 Exit intelligence", callback_data: "ex:start" },
    ],
    [
      { text: "🕸 Forensics", callback_data: `fo:${mint}` },
      { text: "🖼 Report", callback_data: `rep:${mint}` },
    ],
    [
      { text: "🔕 Mute 24h", callback_data: `mute:${mint}` },
      { text: "🛡 Policy", callback_data: "po:menu" },
    ],
  ];
}

/** Muted tokens still update their baseline; they just don't message this chat for 24 hours. */
const isMuted = (chat: string, mint: string) => getJson<number>(`mute:${chat}:${mint}`).then(Boolean, () => false);
const remember = (chat: string, f: Finding) =>
  pushCapped(`hist:${chat}`, { at: new Date().toISOString(), symbol: f.token.symbol, mint: f.token.mint, kind: f.risk ? "risk" : "drop", title: f.risk ? (f.token.signals[0]?.title ?? "Liquidity or holders changed") : "Price fell past your alert level" }, 30).catch(() => {});

/** "🧭 Outpost: 🔴 Get out now · <reason>" */
export const verdictLine = (v: Verdict) => `🧭 <b>Outpost: ${ACTION_LABEL[v.action]}</b> · ${esc(v.reason)}`;

const usd = (n: number) => (Math.abs(n) >= 1000 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(2)}`);
const short = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);

async function bounded<T>(job: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([job, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Timed out")), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

type Finding = { token: TokenRisk; lines: string[]; risk: boolean; drop: boolean };

export function applyCost(token: TokenRisk, findings: Finding[], state: SeenToken, gap: number, limit: number) {
  if (!Number.isFinite(gap)) return;
  if (gap >= limit && !state.costAlert) {
    let finding = findings.find(f => f.token.mint === token.mint);
    if (!finding) {
      finding = { token, lines: [], risk: true, drop: false };
      findings.push(finding);
    }
    finding.risk = true;
    finding.lines.push(`• Estimated cost to exit this holding is ${gap.toFixed(2)}% versus market (policy threshold ${limit}%).`);
  }
  state.costAlert = gap >= limit;
}

export function diff(
  tokens: TokenRisk[],
  seen: Record<string, SeenToken> | null,
  dropPct: number = DEFAULT_PREFS.drop,
  policy: Pick<Prefs, 'liquidity' | 'creator'> = {},
): { findings: Finding[]; next: Record<string, SeenToken> } {
  const next: Record<string, SeenToken> = {};
  const findings: Finding[] = [];
  for (const t of tokens) {
    const prev = seen?.[t.mint];
    const serious = t.signals.filter((s) => SEVERITY_RANK[s.severity] >= SEVERITY_RANK.high);
    // Price reference: the highest price since watching began (or since the last drop alert).
    const price = t.priceUsd;
    let priceRef = prev?.priceRef ?? price ?? null;
    if (price && priceRef && price > priceRef) priceRef = price;
    next[t.mint] = { signals: serious.map((s) => s.id), liquidityUsd: t.facts.liquidityUsd, holders: t.facts.holders, priceRef, valueUsd: t.valueUsd };
    // First time we see a wallet: record a baseline, and report only what's already critical.
    if (prev) {
      next[t.mint].lastQuote = prev.lastQuote;
      next[t.mint].costAlert = prev.costAlert;
    }
    const sales = t.facts.creatorSales24h;
    const crossed = policy.creator && sales != null && sales >= policy.creator;
    if (crossed || (sales == null && prev?.signals.includes("policy-creator"))) next[t.mint].signals.push("policy-creator");
    const fresh = prev ? serious.filter((s) => !prev.signals.includes(s.id)) : serious.filter((s) => s.severity === "critical");
    const lines = fresh.map((s) => `• <b>${esc(s.title)}</b>: ${esc(s.detail)}`);
    if (crossed && !prev?.signals.includes("policy-creator"))
      lines.push(`• Creator sales reached ${usd(sales!)} in 24h (policy threshold ${usd(policy.creator!)}).`);
    if (prev?.liquidityUsd && t.facts.liquidityUsd !== null) {
      const drop = (prev.liquidityUsd - t.facts.liquidityUsd) / prev.liquidityUsd;
      if (drop >= (policy.liquidity ?? 30) / 100) lines.push(`• <b>Liquidity was pulled</b>: down ${(drop * 100).toFixed(0)}% since the last check, from ${usd(prev.liquidityUsd)} to ${usd(t.facts.liquidityUsd)}.`);
    }
    if (prev?.holders && t.facts.holders !== null) {
      const drop = (prev.holders - t.facts.holders) / prev.holders;
      if (drop >= 0.05) lines.push(`• <b>Holders are leaving fast</b>: ${prev.holders.toLocaleString("en-US")} → ${t.facts.holders.toLocaleString("en-US")} since the last check.`);
    }
    const risk = lines.length > 0;
    let dropped = false;
    if (prev && price && prev.priceRef && price <= prev.priceRef * (1 - dropPct / 100)) {
      const pct = ((prev.priceRef - price) / prev.priceRef) * 100;
      lines.push(`• 📉 <b>Down ${pct.toFixed(0)}%</b> from ${fmtPrice(prev.priceRef)} to ${fmtPrice(price)} (your alert is set at ${dropPct}%; change it with /drop).`);
      next[t.mint].priceRef = price; // the next alert needs another fall of the same size
      dropped = true;
    }
    if (lines.length) findings.push({ token: t, lines, risk, drop: dropped });
  }
  return { findings, next };
}

const fmtPrice = (n: number) => (n >= 1 ? `$${n.toFixed(2)}` : n >= 0.01 ? `$${n.toFixed(4)}` : `$${n.toPrecision(3)}`);

export function alertMessage(wallet: string, f: Finding, explanation: string[] = [], verdict?: Verdict) {
  const t = f.token;
  const exit = APP_URL ? `\n<a href="${APP_URL}/exit?mint=${t.mint}&wallet=${wallet}">Exit to USDC →</a>` : "";
  const evidence = t.signals
    .flatMap((s) => s.evidence)
    .filter((e, i, all) => e.href && all.findIndex((x) => x.href === e.href) === i)
    .slice(0, 3)
    .map((e) => `<a href="${e.href}">${esc(e.label)}</a>`)
    .join(" · ");
  return [
    `⚠️ <b>${esc(t.symbol)}</b> in ${short(wallet)} (you hold ${usd(t.valueUsd)})`,
    verdict ? verdictLine(verdict) : "",
    ...f.lines,
    ...explanation,
    evidence ? `Evidence: ${evidence}` : "",
    exit,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Alert for a token the chat watches without holding it. */
export function tokenAlertMessage(f: Finding, explanation: string[] = [], verdict?: Verdict) {
  const t = f.token;
  const evidence = t.signals
    .flatMap((s) => s.evidence)
    .filter((e, i, all) => e.href && all.findIndex((x) => x.href === e.href) === i)
    .slice(0, 3)
    .map((e) => `<a href="${e.href}">${esc(e.label)}</a>`)
    .join(" · ");
  return [
    `👁 <b>${esc(t.symbol)}</b>, a token you're watching`,
    verdict ? verdictLine(verdict) : "",
    ...f.lines,
    ...explanation,
    evidence ? `Evidence: ${evidence}` : "",
    APP_URL ? `<a href="${APP_URL}/token?mint=${t.mint}">Full report →</a>` : "",
  ]
    .filter(Boolean)
    .join(NL);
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

/** Morning summary of one chat's wallets. */
function digestMessage(rows: { wallet: string; scan: WalletScan; before: number | null }[]) {
  const lines = ["☀️ <b>Your Outpost morning check</b>"];
  for (const { wallet, scan, before } of rows) {
    const change = before ? ((scan.totalValueUsd - before) / before) * 100 : null;
    lines.push("", `<b>${short(wallet)}</b>: ${usd(scan.totalValueUsd)}` + (change !== null ? ` (${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(1)}% since yesterday)` : ""));
    const urgent = scan.tokens.filter((t) => SEVERITY_RANK[t.level] >= SEVERITY_RANK.high);
    const watch = scan.tokens.filter((t) => t.level === "medium");
    if (urgent.length) lines.push(...urgent.slice(0, 5).map((t) => `⚠️ <b>${esc(t.symbol)}</b> (${usd(t.valueUsd)}): ${esc(t.signals[0]?.title ?? "")}`));
    if (watch.length) lines.push(`🟡 Keep an eye on: ${watch.slice(0, 6).map((t) => esc(t.symbol)).join(", ")}`);
    if (!urgent.length && !watch.length) lines.push("✅ No red flags in any token.");
    if (APP_URL) lines.push(`<a href="${APP_URL}/?wallet=${wallet}">Full report →</a>`);
  }
  lines.push("", "<i>/digest off to stop these, /digest 6 to change the hour (UTC).</i>");
  return lines.join(NL);
}

const NL = String.fromCharCode(10);
const today = () => new Date().toISOString().slice(0, 10);

async function logEvent(e: Omit<EventLog, "at">) {
  await pushCapped("events", { at: new Date().toISOString(), ...e }, 200).catch(() => {});
}

/** One background run: check every watched wallet and send only new findings. */
export async function runWatch(budgetMs = 50_000, source = "manual") {
  const t0 = Date.now();
  const deadline = t0 + budgetMs;
  const left = () => deadline - Date.now();
  /** Explanation and verdict for an alert, within the time left; the rules decide if Gemini is slow. */
  const enrich = async (t: TokenRisk) => {
    const ex = left() > 12_000 ? await bounded(explainMove(t), 6_000).catch(() => null) : null;
    const v = left() > 10_000 ? await bounded(agentVerdict(t, ex), 8_000).catch(() => rulesVerdict(t, ex)) : rulesVerdict(t, ex);
    return { ex, v };
  };
  const chats = await smembers("subs");
  const stats = { wallets: 0, tokens: 0, alerts: 0, incoming: 0, drops: 0, errors: 0 };
  const tokenScans = new Map<string, TokenRisk>();
  let lastError: string | undefined;
  // Error text for the public log: the message only, with any address removed.
  const noteError = (where: string, err: unknown) => {
    stats.errors++;
    lastError = `${where}: ${(err instanceof Error ? err.message : String(err)).replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, "…").slice(0, 140)}`;
  };
  const track = (f: Finding, v: Verdict) => recordCall({
    at: Date.now(), mint: f.token.mint, symbol: f.token.symbol, price: f.token.priceUsd,
    action: v.action, by: v.by, samples: {}, kind: f.risk ? "risk" : "drop",
    signal: f.risk ? f.token.signals[0]?.title ?? "Policy or liquidity change" : "Price drop",
  }).catch(err => noteError("record", err));
  const measurement = bounded(measure(), 12000).catch(err => noteError("outcomes", err));
  const scanned = new Map<string, WalletScan>();
  const snaps = new Map<string, Snapshot>();
  // Start every scan at once (wallet risk scans, on-chain snapshots, watched tokens); the loops below
  // read the results. Run one after another, a few wallets alone used up the whole time budget.
  const scanJobs = new Map<string, Promise<WalletScan>>();
  const snapJobs = new Map<string, Promise<Snapshot>>();
  const tokenJobs = new Map<string, Promise<TokenRisk | null>>();
  const scanOf = (w: string) => {
    if (!scanJobs.has(w)) scanJobs.set(w, scanWallet(w).then((s) => (scanned.set(w, s), s)));
    return scanJobs.get(w)!;
  };
  const snapOf = (w: string) => {
    if (!snapJobs.has(w)) snapJobs.set(w, snapshot(w));
    return snapJobs.get(w)!;
  };
  const tokenOf = (m: string) => {
    if (!tokenJobs.has(m)) tokenJobs.set(m, scanToken(m).catch(() => null));
    return tokenJobs.get(m)!;
  };
  const silence = <T,>(p: Promise<T>) => (p.catch(() => {}), p);
  const [allSubs, allWatches] = await Promise.all([Promise.all(chats.map((c) => getJson<Sub>(`sub:${c}`))), Promise.all(chats.map((c) => getTokenWatch(c)))]);
  for (const sub of allSubs) for (const w of sub?.wallets ?? []) {
    silence(scanOf(w));
    silence(snapOf(w));
  }
  for (const tw of allWatches) for (const m of tw.mints) silence(tokenOf(m));

  for (const chat of chats) {
    if (Date.now() - t0 > budgetMs) break;
    const sub = await getJson<Sub>(`sub:${chat}`);
    const prefs = await getPrefs(chat);
    const digestRows: { wallet: string; scan: WalletScan; before: number | null }[] = [];
    const wantDigest = prefs.digest && new Date().getUTCHours() === prefs.digestHourUtc && (await getJson<string>(`digest:${chat}`)) !== today();

    for (const wallet of sub?.wallets ?? []) {
      if (Date.now() - t0 > budgetMs) break;
      stats.wallets++;
      // 1. Risk signals and price drops.
      try {
        if (left() < 15_000) break;
        const scan = await bounded(scanOf(wallet), left() - 10_000);
        const key = `seen:${chat}:${wallet}`;
        const previous = await getJson<Record<string, SeenToken>>(key);
        const { findings, next } = diff(scan.tokens, previous, prefs.drop, prefs);
        // Limit extra Jupiter traffic. Choose the least recently sampled holding.
        if (prefs.cost && Date.now() - t0 < budgetMs - 8000) {
          const target = scan.tokens.filter(t => t.balance > 0).sort((a,b) => (next[a.mint].lastQuote ?? 0) - (next[b.mint].lastQuote ?? 0))[0];
          if (target) {
            next[target.mint].lastQuote = Date.now();
            try {
              const q = await bounded(priceCheck({ input: target.mint, output: "USDC", amount: target.balance }), 6500);
              if (q.gapPct !== null) applyCost(target, findings, next[target.mint], q.gapPct, prefs.cost);
            } catch (err) {
              noteError("exit quote", err);
            }
          }
        }
        // Save what we're about to report first: if the run is cut off, nothing is sent twice.
        await setJson(key, next);
        for (const f of findings) {
          if (await isMuted(chat, f.token.mint)) continue;
          const { ex, v } = await enrich(f.token);
          await send(chat, alertMessage(wallet, f, ex ? explanationLines(ex) : [], v), alertButtons(f.token.mint, wallet));
          await remember(chat, f);
          await track(f, v);
          if (f.drop) stats.drops++;
          if (f.risk) stats.alerts++;
          await logEvent({ kind: f.risk ? "risk" : "drop", token: f.token.symbol, detail: f.risk ? (f.token.signals[0]?.title ?? "Liquidity or holders fell") : "Price fell past the alert level" });
        }
        if (wantDigest) {
          const before = await getJson<number>(`digval:${chat}:${wallet}`);
          digestRows.push({ wallet, scan, before });
          await setJson(`digval:${chat}:${wallet}`, scan.totalValueUsd);
        }
      } catch (err) {
        noteError("scan", err);
        console.error("watch failed", chat, wallet, err);
      }
      // 2. Anything someone else sent to the wallet since the last check.
      if (left() < 12_000) continue;
      try {
        // Capped: the public Solana RPC can be slow from Vercel, and this check mustn't starve the rest.
        const incomingCap = () => Math.max(1_000, Math.min(10_000, left() - 8_000));
        const now = snaps.get(wallet) ?? (await bounded(snapOf(wallet), incomingCap()));
        snaps.set(wallet, now);
        const holdKey = `hold:${chat}:${wallet}`;
        const prev = await getJson<SnapshotWithTime>(holdKey);
        if (prev) {
          // Save the new snapshot first: a slow lookup must never make every later run retry the same work.
          await setJson(holdKey, { ...now, takenAt: Date.now() });
          const cap = incomingCap();
          const receipts = await bounded(findIncoming(wallet, prev, now, Date.now() + cap - 1_500), cap + 2_000);
          if (receipts.length) {
            await send(chat, incomingMessage(wallet, receipts));
            stats.incoming++;
            const kinds = [...new Set(receipts.map((r) => (r.kind === "nft" ? "NFT" : r.kind === "sol" ? "SOL" : "token")))];
            await logEvent({ kind: "incoming", token: receipts[0].symbol ?? receipts[0].name, detail: `${receipts.length} arrival${receipts.length > 1 ? "s" : ""} (${kinds.join(", ")})` });
          }
        } else await setJson(holdKey, { ...now, takenAt: Date.now() });
      } catch (err) {
        noteError("incoming", err);
        console.error("incoming check failed", chat, wallet, err);
      }
    }
    // 3. Tokens the chat watches without holding them.
    try {
      const tw = await getTokenWatch(chat);
      // Token scans were started at the beginning of the run, so this mostly reads finished results.
      if (tw.mints.length && left() > 6_000) {
        const missing = tw.mints.filter((m) => !tokenScans.has(m));
        const [fresh, prices] = await bounded(
          Promise.all([Promise.all(missing.map((m) => tokenOf(m))), tokenPrices(tw.mints).catch(() => ({}) as Record<string, number>)]),
          Math.max(1_000, left() - 4_000),
        );
        missing.forEach((m, i) => fresh[i] && tokenScans.set(m, fresh[i]!));
        const tokens = tw.mints.map((m) => tokenScans.get(m)).filter((t): t is TokenRisk => !!t);
        for (const t of tokens) if (t.priceUsd === null && prices[t.mint]) t.priceUsd = prices[t.mint];
        const key = `tseen:${chat}`;
        const prevSeen = await getJson<Record<string, SeenToken>>(key);
        const { findings, next } = diff(tokens, prevSeen ?? {}, prefs.drop, prefs);
        await setJson(key, { ...(prevSeen ?? {}), ...next }); // saved before sending, as above
        for (const f of findings) {
          if (await isMuted(chat, f.token.mint)) continue;
          const { ex, v } = await enrich(f.token);
          await send(chat, tokenAlertMessage(f, ex ? explanationLines(ex) : [], v), alertButtons(f.token.mint));
          await remember(chat, f);
          await track(f, v);
          if (f.drop) stats.drops++;
          if (f.risk) stats.alerts++;
          await logEvent({ kind: f.risk ? "risk" : "drop", token: f.token.symbol, detail: `${f.risk ? (f.token.signals[0]?.title ?? "Liquidity or holders fell") : "Price fell past the alert level"} (watched token)` });
        }
        stats.tokens += tokens.length;
      }
    } catch (err) {
      noteError("tokens", err);
      console.error("token watch failed", chat, err);
    }
    // 4. Morning digest, once a day at the chat's chosen hour.
    if (wantDigest && digestRows.length) {
      try {
        await send(chat, digestMessage(digestRows));
        await setJson(`digest:${chat}`, today());
        await logEvent({ kind: "digest", token: null, detail: `Morning check of ${digestRows.length} wallet${digestRows.length > 1 ? "s" : ""}` });
      } catch (err) {
        noteError("digest", err);
        console.error("digest failed", chat, err);
      }
    }
  }
  // 5. Daily new-pool scout at 08:00 UTC for chats that turned it on.
  try {
    if (left() > 15_000 && new Date().getUTCHours() === 8 && (await getJson<string>("scout:sent")) !== today()) {
      const subs = await smembers("scout:subs");
      if (subs.length) {
        await setJson("scout:sent", today()); // once a day, even if this run is cut short
        const brief = await bounded(cachedScout(), left() - 5_000);
        for (const chat of subs) await send(chat, scoutMessage(brief, esc)).catch((e) => console.error("scout send failed", chat, e));
        await logEvent({ kind: "scout", token: null, detail: `Screened ${brief.screened} new pools, ${brief.passed.length} passed` });
      }
      await setJson("scout:sent", today());
    }
  } catch (err) {
    noteError("scout", err);
  }
  await measurement;
  const run: RunLog = { at: new Date().toISOString(), source, ms: Date.now() - t0, ...stats, ...(lastError ? { lastError } : {}) };
  await pushCapped("runs", run, 300).catch(() => {});
  return { chats: chats.length, ...run };
}
