// POST /api/telegram → Telegram webhook.
//   <wallet address>  full risk report on every token, with 🔔 Watch / Sell buttons
//   <token address>   check one token before buying
//   /start <code>     connect the wallet behind a link from the website
//   /status           re-check watched wallets now
//   /list             wallets being watched, with report / stop buttons
//   /stop             stop all alerts
//   /help             what the bot does
// Buttons send callback data: w:<wallet> watch, u:<wallet> unwatch, r:<wallet> report.
import { APP_URL } from "@/lib/app-url";
import { parsePolicy, describe } from "@/lib/policy";
import { scanCleanup } from "@/lib/cleanup";
import { tokenInfo } from "@/lib/coingecko";
import { scanWallet } from "@/lib/risk";
import { del, getJson, getPrefs, getTokenWatch, MAX_TOKENS_WATCHED, sadd, setJson, setPrefs, srem, type SeenToken, type Sub } from "@/lib/store";
import { tokenPrices } from "@/lib/coingecko";
import { scanToken } from "@/lib/risk";
import { esc, send, tg, typing } from "@/lib/telegram";
import { baselineHoldings, diff, summaryMessage, verdictLine } from "@/lib/alerts";
import { geminiConfigured } from "@/lib/gemini";
import { agentVerdict, askAboutToken } from "@/lib/verdict";
import { memoHtml, writeMemo } from "@/lib/memo";
import { cachedScout, scoutMessage } from "@/lib/scout";
import { CHECK_PROMPT, HELP, historyLines, settingsMenu, short, tokenReport, walletReport, WALLET_PROMPT, welcomeMenu } from "@/lib/bot-messages";
import { tokenProfile } from "@/lib/token-profile";
import { explainMove, explanationLines } from "@/lib/explain";
import { exitForWallet, exitQuote, forensics, routeCallback } from "@/lib/bot-router";
import { homeScreen, isAddress, performanceScreen, policyFromText, policyScreen, replayMenu, savedPolicy, sendReport } from "@/lib/bot-features";
import { firstDelivery, getSession, setSession, show } from "@/lib/bot-ui";
import { readCalls } from "@/lib/store";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_WALLETS = 5;

type Update = {
  update_id?: number;
  message?: { message_id?: number; chat?: { id?: number }; text?: string };
  callback_query?: { id: string; data?: string; message?: { message_id?: number; chat?: { id?: number } } };
};

const getSub = async (chat: string) => (await getJson<Sub>(`sub:${chat}`)) ?? { wallets: [] };

async function watch(chat: string, wallet: string) {
  const sub = await getSub(chat);
  if (!sub.wallets.includes(wallet)) {
    if (sub.wallets.length >= MAX_WALLETS) return send(chat, `You're already watching ${MAX_WALLETS} wallets. Stop one from /list first.`);
    sub.wallets.push(wallet);
  }
  await setJson(`sub:${chat}`, sub);
  await sadd("subs", chat);
  const scan = await scanWallet(wallet);
  // Record today's state as the baseline, so later alerts are only about what changes.
  await setJson(`seen:${chat}:${wallet}`, diff(scan.tokens, null).next);
  await baselineHoldings(chat, wallet).catch((err) => console.error("baseline failed", err));
  return send(chat, summaryMessage(wallet, scan.tokens, scan.totalValueUsd) + "\n📥 I'll also tell you when anyone sends this wallet tokens, NFTs or SOL.");
}

async function unwatch(chat: string, wallet: string) {
  const sub = await getSub(chat);
  sub.wallets = sub.wallets.filter((w) => w !== wallet);
  await del(`seen:${chat}:${wallet}`);
  await del(`hold:${chat}:${wallet}`);
  if (sub.wallets.length) await setJson(`sub:${chat}`, sub);
  else {
    await del(`sub:${chat}`);
    await dropChatIfIdle(chat);
  }
  return send(chat, `🔕 Stopped watching <code>${short(wallet)}</code>.` + (sub.wallets.length ? "" : " You're not watching any wallet now."));
}

/** Remove a chat from the watcher only when it watches no wallet and no token. */
async function dropChatIfIdle(chat: string) {
  const [sub, tw] = await Promise.all([getSub(chat), getTokenWatch(chat)]);
  if (!sub.wallets.length && !tw.mints.length) await srem("subs", chat);
}

async function watchToken(chat: string, mint: string) {
  const tw = await getTokenWatch(chat);
  if (!tw.mints.includes(mint)) {
    if (tw.mints.length >= MAX_TOKENS_WATCHED) return send(chat, `You're already watching ${MAX_TOKENS_WATCHED} tokens. Remove one from /tokens first.`);
    tw.mints.push(mint);
  }
  // Baseline: today's state, so alerts are only about what changes from now on.
  const [t, prices] = await Promise.all([scanToken(mint), tokenPrices([mint]).catch(() => ({}) as Record<string, number>)]);
  if (t.priceUsd === null && prices[mint]) t.priceUsd = prices[mint];
  const seen = (await getJson<Record<string, SeenToken>>(`tseen:${chat}`)) ?? {};
  seen[mint] = diff([t], null).next[mint];
  await setJson(`tseen:${chat}`, seen);
  await setJson(`tw:${chat}`, tw);
  await sadd("subs", chat);
  return send(
    chat,
    `👁 Watching <b>${esc(t.symbol)}</b>. I'll message you if it turns dangerous: the creator selling, liquidity pulled, holders leaving, new on-chain traps, or a fall of your /drop level from its high.\nSee all your tokens with /tokens.`,
  );
}

async function unwatchToken(chat: string, mint: string) {
  const tw = await getTokenWatch(chat);
  tw.mints = tw.mints.filter((m) => m !== mint);
  const seen = (await getJson<Record<string, SeenToken>>(`tseen:${chat}`)) ?? {};
  delete seen[mint];
  if (tw.mints.length) {
    await setJson(`tw:${chat}`, tw);
    await setJson(`tseen:${chat}`, seen);
  } else {
    await del(`tw:${chat}`);
    await del(`tseen:${chat}`);
    await dropChatIfIdle(chat);
  }
  return send(chat, `👁 Stopped watching that token.${tw.mints.length ? "" : " You're not watching any token now."}`);
}

/** The /tokens list: one tap per token for a fresh report. */
async function tokensMessage(chat: string) {
  const tw = await getTokenWatch(chat);
  if (!tw.mints.length) return send(chat, "You're not watching any token. Paste a token address, then tap 👁 Watch this token.");
  await typing(chat);
  const [scans, prices] = await Promise.all([Promise.all(tw.mints.map((m) => scanToken(m).catch(() => null))), tokenPrices(tw.mints).catch(() => ({}) as Record<string, number>)]);
  const LV = { critical: "🔴", high: "🟠", medium: "🟡", low: "🟢" } as const;
  const lines = [`👁 <b>Tokens you're watching</b> (${tw.mints.length}/${MAX_TOKENS_WATCHED})`, ""];
  const buttons = tw.mints.map((m, i) => {
    const t = scans[i];
    const sym = t?.symbol ?? short(m);
    const ch = t?.facts.priceChange?.h24;
    lines.push(`${t ? LV[t.level] : "⚪️"} <b>${esc(sym)}</b>${prices[m] ? ` · $${prices[m] < 0.01 ? prices[m].toPrecision(3) : prices[m].toFixed(4)}` : ""}${ch !== undefined && ch !== null ? ` · 24h ${ch > 0 ? "+" : ""}${ch.toFixed(1)}%` : ""}${t?.signals[0] ? ` · ${esc(t.signals[0].title)}` : ""}`);
    return [
      { text: `📋 ${sym}`.slice(0, 40), callback_data: `k:${m}` },
      { text: "✖ Remove", callback_data: `x:${m}` },
    ];
  });
  lines.push("", "Tap a token for its full report.");
  return send(chat, lines.join("\n"), buttons);
}

async function walletMessage(chat: string, wallet: string) {
  await typing(chat);
  const [scan, sub, clean] = await Promise.all([scanWallet(wallet), getSub(chat), scanCleanup(wallet, false).catch(() => null)]);
  const cleanup = clean ? { approvals: clean.approvals.length, empty: clean.empty.length, reclaimLamports: clean.reclaimLamports } : null;
  const { html, buttons } = walletReport(scan, APP_URL, sub.wallets.includes(wallet), cleanup);
  await setSession(chat, { wallet });
  buttons.push([{ text: "🚪 Exit intelligence for this wallet", callback_data: "exnew" }]);
  return send(chat, html, buttons);
}

/** A pasted address is either a token (CoinGecko knows it) or a wallet. */
async function addressMessage(chat: string, address: string) {
  await typing(chat);
  const isToken = await tokenInfo(address).then(
    (i) => Boolean(i?.symbol || i?.name),
    () => false,
  );
  if (!isToken) return walletMessage(chat, address);
  return tokenMessage(chat, address);
}

/** Full "check before you buy" report for one token, with a watch / stop-watching button. */
async function tokenMessage(chat: string, address: string) {
  await typing(chat);
  const [profile, tw] = await Promise.all([tokenProfile(address), getTokenWatch(chat)]);
  const t = profile.risk;
  // Explain the recent trading whenever the token is moving or flagged.
  const moving = t.facts.priceChange && (Math.abs(t.facts.priceChange.h1) >= 5 || Math.abs(t.facts.priceChange.h24) >= 15);
  const ex = moving || t.signals.length ? await explainMove(t).catch(() => null) : null;
  const verdict = await agentVerdict(t, ex);
  const { html, buttons } = tokenReport(t, ex ? explanationLines(ex) : [], {
    history: historyLines(profile),
    priceUsd: profile.market.priceUsd,
    fullUrl: APP_URL ? `${APP_URL}/token?mint=${address}` : null,
  });
  // The agent's call goes right under the token's name and risk level.
  const lines = html.split("\n");
  lines.splice(2, 0, verdictLine(verdict));
  const watching = tw.mints.includes(address);
  buttons.unshift([watching ? { text: "👁 Stop watching this token", callback_data: `x:${address}` } : { text: "👁 Watch this token", callback_data: `t:${address}` }]);
  buttons.splice(1, 0, [{ text: "📝 Due-diligence memo", callback_data: `d:${address}` }]);
  if (geminiConfigured()) buttons.splice(2, 0, [{ text: "🤖 Ask Outpost about it", callback_data: `a:${address}` }]);
  buttons.splice(buttons.length - 1, 0, [
    { text: "🕸 Forensics", callback_data: `fo:${address}` },
    { text: "🖼 Report", callback_data: `rep:${address}` },
  ]);
  await setJson(`last:${chat}`, address, 24 * 3600).catch(() => {}); // the token free-text questions are about
  await setSession(chat, { mint: address });
  return send(chat, lines.join("\n"), buttons);
}

const stripTags = (s: string) => s.replace(/<[^>]+>/g, "");

/** Due-diligence memo, split into messages under Telegram's 4,096-character limit. */
async function memoMessage(chat: string, mint: string) {
  await send(chat, "📝 Writing a due-diligence memo: price history, liquidity, holders, security and same-category peers, every figure linked to its source. About 30 seconds…");
  await typing(chat);
  const html = memoHtml(await writeMemo(mint), esc);
  const parts: string[] = [];
  let cur = "";
  for (const block of html.split("\n\n")) {
    if (cur && cur.length + block.length + 2 > 3900) {
      parts.push(cur);
      cur = block;
    } else cur = cur ? `${cur}\n\n${block}` : block;
  }
  if (cur) parts.push(cur);
  for (const [i, part] of parts.entries())
    await send(chat, part, i === parts.length - 1 && APP_URL ? [[{ text: "🌐 Open the full report", url: `${APP_URL}/token?mint=${mint}` }]] : undefined);
}

/** "Ask Outpost": answer a free-text question about the last token checked in this chat. */
async function askMessage(chat: string, question: string) {
  const mint = await getJson<string>(`last:${chat}`);
  if (!mint) return send(chat, "🤖 Paste a token address first. Then ask me anything about it, like <i>is it safe to put $200 in?</i> or <i>who is selling?</i>");
  await typing(chat);
  const profile = await tokenProfile(mint);
  const t = profile.risk;
  const ex = await explainMove(t).catch(() => null);
  const answer = await askAboutToken(question, t, ex, { history: historyLines(profile).map(stripTags) });
  if (!answer) return send(chat, "🤖 I can't answer questions right now. Paste a token address for its full report instead.");
  return send(
    chat,
    `🤖 <b>Outpost on ${esc(t.symbol)}</b>\n${esc(answer)}\n\n<i>From live CoinGecko and Solana data. Not financial advice. Ask another question, or paste a different token.</i>`,
  );
}

/** Buttons from the welcome menu (m:*) and alert settings (s:*). */
async function onMenu(chat: string, kind: string, what: string) {
  if (kind === "s") {
    if (what.startsWith("d") && [10, 20, 30, 50].includes(Number(what.slice(1)))) await setPrefs(chat, { drop: Number(what.slice(1)) });
    if (what === "on" || what === "off") await setPrefs(chat, { digest: what === "on" });
    const s = settingsMenu(await getPrefs(chat));
    return send(chat, s.html, s.buttons);
  }
  if (what === "menu") {
    const m = welcomeMenu(APP_URL);
    return send(chat, m.html, m.buttons);
  }
  if (what === "check") return send(chat, CHECK_PROMPT.html, CHECK_PROMPT.buttons);
  if (what === "wallet") return send(chat, WALLET_PROMPT.html, WALLET_PROMPT.buttons);
  if (what === "tokens") return tokensMessage(chat);
  if (what === "list") return listMessage(chat);
  if (what === "settings") {
    const s = settingsMenu(await getPrefs(chat));
    return send(chat, s.html, s.buttons);
  }
  if (what === "help") return send(chat, HELP, [[{ text: "⬅️ Menu", callback_data: "m:menu" }]]);
}

async function listMessage(chat: string) {
  const sub = await getSub(chat);
  if (!sub.wallets.length) return send(chat, "You're not watching any wallet yet. Paste a wallet address, then tap 🔔 Watch.", WALLET_PROMPT.buttons);
  return send(
    chat,
    `🔔 Watching ${sub.wallets.length} wallet${sub.wallets.length > 1 ? "s" : ""}:\n${sub.wallets.map((w) => `• <code>${w}</code>`).join("\n")}`,
    sub.wallets.map((w) => [
      { text: `📋 ${short(w)}`, callback_data: `r:${w}` },
      { text: "🔕 Stop", callback_data: `u:${w}` },
    ]),
  );
}

async function onCallback(q: NonNullable<Update["callback_query"]>) {
  const chat = q.message?.chat?.id ? String(q.message.chat.id) : null;
  const [kind, wallet] = (q.data ?? "").split(":");
  // New screens (menus, Radar, Exit, Policy, Replay, Performance, Forensics, Reports).
  if (chat && q.data && /^(nav|rd|ex|exw|exnew|ext|exq|exc|po|rp|pf|fo|rep|mon|hist|sc|dd|ask|mute)(:|$)/.test(q.data)) {
    const slow = /^(rd:r|ext|exq|fo:|rep:|rp:img|pf:img|sc:now)/.test(q.data) && !/^(fo|rep):ask/.test(q.data);
    await tg("answerCallbackQuery", { callback_query_id: q.id, text: slow ? "Working on it…" : undefined }).catch(() => {});
    if (await routeCallback(chat, q.data, q.message?.message_id)) return;
  }
  if (kind === "m" && wallet === "menu" && chat) {
    await tg("answerCallbackQuery", { callback_query_id: q.id }).catch(() => {});
    return show(chat, homeScreen(), q.message?.message_id);
  }
  if (chat && q.data?.startsWith("policy:")) {
    await tg("answerCallbackQuery", { callback_query_id: q.id }).catch(() => {});
    const policy = parsePolicy(q.data.slice(7));
    if (!policy) return send(chat, "Invalid policy. Try /policy.");
    await setPrefs(chat, policy);
    return send(chat, "Protection saved. " + describe(policy));
  }
  // Menu and settings buttons carry a word, not an address.
  if (kind === "m" || kind === "s") {
    await tg("answerCallbackQuery", { callback_query_id: q.id }).catch(() => {});
    if (chat) await onMenu(chat, kind, wallet ?? "");
    return;
  }
  await tg("answerCallbackQuery", { callback_query_id: q.id, text: kind === "w" || kind === "t" ? "Setting up alerts…" : kind === "r" || kind === "k" ? "Checking…" : kind === "d" ? "Writing the memo…" : undefined }).catch(() => {});
  if (!chat || !BASE58.test(wallet ?? "")) return;
  if (kind === "w") await watch(chat, wallet);
  else if (kind === "u") await unwatch(chat, wallet);
  else if (kind === "r") await walletMessage(chat, wallet);
  else if (kind === "t") await watchToken(chat, wallet);
  else if (kind === "x") await unwatchToken(chat, wallet);
  else if (kind === "k") await tokenMessage(chat, wallet);
  else if (kind === "d") await memoMessage(chat, wallet);
  else if (kind === "a") {
    await setJson(`last:${chat}`, wallet, 24 * 3600);
    await send(chat, "🤖 Ask me anything about this token. For example:\n• <i>Is it safe to put $200 in?</i>\n• <i>Who is selling, and why is it falling?</i>\n• <i>What would make you tell me to get out?</i>");
  }
}

/** Answers to a guided prompt ("send a token address", "send a percentage"…). True when handled. */
async function onAwaited(chat: string, text: string): Promise<boolean> {
  const s = await getSession(chat);
  if (!s.awaiting || text.startsWith("/")) return false;
  const want = s.awaiting;
  if (want === "exit-custom") {
    const n = Number(text.replace("%", "").trim());
    if (!Number.isFinite(n) || n <= 0 || n > 100) {
      await send(chat, "Send a number from 1 to 100, e.g. <code>40</code>. Or /cancel.");
      return true;
    }
    await setSession(chat, { awaiting: undefined });
    await exitQuote(chat, undefined, [...new Set([Math.round(n), 100])].sort((a, b) => a - b));
    return true;
  }
  if (want === "ask") {
    await setSession(chat, { awaiting: undefined });
    await askMessage(chat, text);
    return true;
  }
  if (!isAddress(text)) {
    await send(chat, "That doesn't look like a Solana address (32–44 letters and numbers). Paste it again, or /cancel.");
    return true;
  }
  await setSession(chat, { awaiting: undefined });
  if (want === "forensics") await forensics(chat, text.trim());
  else if (want === "report") await sendReport(chat, text.trim());
  else if (want === "dd") await memoMessage(chat, text.trim());
  else if (want === "exit-wallet") await exitForWallet(chat, text.trim());
  return true;
}

async function onMessage(chat: string, text: string) {
  const command = text.split(/\s+/)[0].split("@")[0].toLowerCase();
  const arg = text.split(/\s+/)[1] ?? "";
  if (command === "/cancel") {
    await setSession(chat, { awaiting: undefined });
    return show(chat, homeScreen());
  }
  if (await onAwaited(chat, text)) return;
  if (/^alert me /i.test(text)) {
    const screen = await policyFromText(chat, text);
    if (!screen) return send(chat, "I couldn't read that rule. Try: <i>Alert me if liquidity drops 20%, the creator sells $5000, or exit costs 4%</i>. Or open /policy to set it with buttons.");
    return show(chat, { ...screen, html: "Here's what I understood. Nothing is saved until you tap ✅ Save policy.\n\n" + screen.html });
  }
  if (command === "/policy" || /^\/start\s+policy_/.test(text)) {
    const args = text.replace(/^\/\S+\s*/, "").replace(/^policy_/, "").replaceAll("_", " ");
    const policy = parsePolicy(args);
    const saved = await savedPolicy(chat);
    await setSession(chat, { policyDraft: policy ?? undefined });
    return show(chat, policyScreen(saved, policy));
  }
  if (command === "/home" || command === "/menu") return show(chat, homeScreen());
  if (command === "/radar") return routeCallback(chat, "rd:0:all");
  if (command === "/replay") return show(chat, replayMenu());
  if (command === "/performance") {
    const calls = (await readCalls().catch(() => [])).map((x) => x.call);
    return show(chat, performanceScreen(calls, 7));
  }
  if (command === "/exit") {
    if (isAddress(arg)) return exitForWallet(chat, arg);
    return routeCallback(chat, "ex:start");
  }
  if (command === "/forensics") {
    const mint = isAddress(arg) ? arg : (await getSession(chat)).mint;
    if (mint && isAddress(arg)) return forensics(chat, mint);
    return routeCallback(chat, "fo:ask");
  }
  if (command === "/report") {
    const mint = isAddress(arg) ? arg : null;
    if (mint) return sendReport(chat, mint);
    return routeCallback(chat, "rep:ask");
  }
  if (command === "/start") {
    const code = text.split(/\s+/)[1];
    if (code?.startsWith("t_") && BASE58.test(code.slice(2))) {
      await tokenMessage(chat, code.slice(2));
      return watchToken(chat, code.slice(2));
    }
    const link = code ? await getJson<{ wallet: string }>(`link:${code}`) : null;
    if (!link) return show(chat, homeScreen());
    await del(`link:${code}`);
    return watch(chat, link.wallet);
  }
  if (BASE58.test(text)) return addressMessage(chat, text);
  if (command === "/help") return send(chat, HELP, [[{ text: "⬅️ Menu", callback_data: "m:menu" }]]);
  if (command === "/settings") return onMenu(chat, "m", "settings");
  if (command === "/tokens") return tokensMessage(chat);
  if (command === "/drop") {
    const n = Number(text.split(/\s+/)[1]);
    if (!Number.isFinite(n) || n < 5 || n > 90) {
      const p = await getPrefs(chat);
      return send(chat, `📉 You get an alert when a token falls <b>${p.drop}%</b> from its high since you started watching.\nChange it with e.g. <code>/drop 30</code> (5 to 90).`);
    }
    await setPrefs(chat, { drop: Math.round(n) });
    return send(chat, `📉 Done: I'll alert you when a token you hold falls ${Math.round(n)}% from its high.`);
  }
  if (command === "/digest") {
    const arg = (text.split(/\s+/)[1] ?? "").toLowerCase();
    if (arg === "off") {
      await setPrefs(chat, { digest: false });
      return send(chat, "☀️ Morning digest turned off. <code>/digest on</code> to turn it back on.");
    }
    const hour = Number(arg);
    if (arg === "on" || (arg !== "" && Number.isInteger(hour) && hour >= 0 && hour <= 23)) {
      await setPrefs(chat, { digest: true, ...(arg === "on" ? {} : { digestHourUtc: hour }) });
      const p = await getPrefs(chat);
      return send(chat, `☀️ Morning digest on, every day at ${String(p.digestHourUtc).padStart(2, "0")}:00 UTC.`);
    }
    const p = await getPrefs(chat);
    return send(chat, `☀️ Morning digest is <b>${p.digest ? `on, at ${String(p.digestHourUtc).padStart(2, "0")}:00 UTC` : "off"}</b>.\n<code>/digest off</code>, <code>/digest on</code>, or <code>/digest 6</code> to pick the hour (UTC).`);
  }
  if (command === "/status") {
    const sub = await getSub(chat);
    if (!sub.wallets.length) return send(chat, "You're not watching any wallet. Paste an address to check it, then tap 🔔 Watch.");
    for (const w of sub.wallets) await walletMessage(chat, w);
    return;
  }
  if (command === "/list") return listMessage(chat);
  if (command === "/stop") {
    const sub = await getSub(chat);
    for (const w of sub.wallets) {
      await del(`seen:${chat}:${w}`);
      await del(`hold:${chat}:${w}`);
    }
    await del(`sub:${chat}`);
    await del(`tw:${chat}`);
    await del(`tseen:${chat}`);
    await srem("subs", chat);
    return send(chat, "Alerts stopped. Paste a wallet address any time to start again.");
  }
  if (command === "/scout") {
    const arg = (text.split(/\s+/)[1] ?? "").toLowerCase();
    if (arg === "on") {
      await sadd("scout:subs", chat);
      return send(chat, "🔭 New-pool scout on: every morning at 08:00 UTC I'll send the new Solana pools that pass my checks, and why the rest were dropped. <code>/scout off</code> to stop.");
    }
    if (arg === "off") {
      await srem("scout:subs", chat);
      return send(chat, "🔭 New-pool scout off.");
    }
    await send(chat, "🔭 Screening Solana pools opened in the last 24h…");
    await typing(chat);
    return send(chat, scoutMessage(await cachedScout(), esc) + "\n<i>Get this every morning with /scout on.</i>");
  }
  if (command === "/memo") {
    const arg = text.split(/\s+/)[1] ?? "";
    const mint = BASE58.test(arg) ? arg : await getJson<string>(`last:${chat}`);
    if (!mint) return send(chat, "📝 Send <code>/memo &lt;token address&gt;</code>, or paste a token first and tap 📝 Due-diligence memo.");
    return memoMessage(chat, mint);
  }
  if (command === "/ask") {
    const q = text.replace(/^\/ask(@\w+)?\s*/i, "");
    if (q) return askMessage(chat, q);
  }
  // Any other plain text is a question about the last token checked.
  if (geminiConfigured() && !text.startsWith("/") && text.length >= 4) return askMessage(chat, text);
  return send(chat, "Paste a Solana token or wallet address, or pick from the menu.", [[{ text: "📋 Open the menu", callback_data: "m:menu" }]]);
}

export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || request.headers.get("x-telegram-bot-api-secret-token") !== secret) return new Response("forbidden", { status: 403 });
  const update = (await request.json().catch(() => null)) as Update | null;
  // Telegram re-delivers updates it thinks failed; handle each one once.
  if (typeof update?.update_id === "number" && !(await firstDelivery(update.update_id))) return Response.json({ ok: true, duplicate: true });
  const chat = update?.message?.chat?.id ? String(update.message.chat.id) : update?.callback_query?.message?.chat?.id ? String(update.callback_query.message.chat.id) : null;
  try {
    if (update?.callback_query) await onCallback(update.callback_query);
    else if (chat && update?.message?.text) await onMessage(chat, update.message.text.trim());
  } catch (err) {
    console.error("telegram webhook failed", err);
    if (chat) await send(chat, "Something went wrong on my side. Please try again in a minute.").catch(() => {});
  }
  return Response.json({ ok: true });
}
