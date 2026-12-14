// POST /api/telegram → Telegram webhook.
//   <wallet address>  full risk report on every token, with 🔔 Watch / Sell buttons
//   <token address>   check one token before buying
//   /start <code>     connect the wallet behind a link from the website
//   /status           re-check watched wallets now
//   /list             wallets being watched, with report / stop buttons
//   /stop             stop all alerts
//   /help             what the bot does
// Buttons send callback data: w:<wallet> watch, u:<wallet> unwatch, r:<wallet> report.
import { scanCleanup } from "@/lib/cleanup";
import { tokenInfo } from "@/lib/coingecko";
import { scanWallet } from "@/lib/risk";
import { del, getJson, getPrefs, sadd, setJson, setPrefs, srem, type Sub } from "@/lib/store";
import { send, tg, typing } from "@/lib/telegram";
import { baselineHoldings, diff, summaryMessage } from "@/lib/alerts";
import { HELP, historyLines, short, tokenReport, walletReport } from "@/lib/bot-messages";
import { tokenProfile } from "@/lib/token-profile";
import { explainMove, explanationLines } from "@/lib/explain";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_WALLETS = 5;
const APP_URL = (process.env.APP_URL || "").replace(/\/$/, "");

type Update = {
  message?: { chat?: { id?: number }; text?: string };
  callback_query?: { id: string; data?: string; message?: { chat?: { id?: number } } };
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
    await srem("subs", chat);
  }
  return send(chat, `🔕 Stopped watching <code>${short(wallet)}</code>.` + (sub.wallets.length ? "" : " You're not watching any wallet now."));
}

async function walletMessage(chat: string, wallet: string) {
  await typing(chat);
  const [scan, sub, clean] = await Promise.all([scanWallet(wallet), getSub(chat), scanCleanup(wallet, false).catch(() => null)]);
  const cleanup = clean ? { approvals: clean.approvals.length, empty: clean.empty.length, reclaimLamports: clean.reclaimLamports } : null;
  const { html, buttons } = walletReport(scan, APP_URL, sub.wallets.includes(wallet), cleanup);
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
  const profile = await tokenProfile(address);
  const t = profile.risk;
  // Explain the recent trading whenever the token is moving or flagged.
  const moving = t.facts.priceChange && (Math.abs(t.facts.priceChange.h1) >= 5 || Math.abs(t.facts.priceChange.h24) >= 15);
  const ex = moving || t.signals.length ? await explainMove(t).catch(() => null) : null;
  const { html, buttons } = tokenReport(t, ex ? explanationLines(ex) : [], {
    history: historyLines(profile),
    priceUsd: profile.market.priceUsd,
    fullUrl: APP_URL ? `${APP_URL}/token?mint=${address}` : null,
  });
  return send(chat, html, buttons);
}

async function onCallback(q: NonNullable<Update["callback_query"]>) {
  const chat = q.message?.chat?.id ? String(q.message.chat.id) : null;
  const [kind, wallet] = (q.data ?? "").split(":");
  await tg("answerCallbackQuery", { callback_query_id: q.id, text: kind === "w" ? "Setting up alerts…" : kind === "r" ? "Checking…" : undefined }).catch(() => {});
  if (!chat || !BASE58.test(wallet ?? "")) return;
  if (kind === "w") await watch(chat, wallet);
  else if (kind === "u") await unwatch(chat, wallet);
  else if (kind === "r") await walletMessage(chat, wallet);
}

async function onMessage(chat: string, text: string) {
  const command = text.split(/\s+/)[0].split("@")[0].toLowerCase();
  if (command === "/start") {
    const code = text.split(/\s+/)[1];
    const link = code ? await getJson<{ wallet: string }>(`link:${code}`) : null;
    if (!link) return send(chat, HELP);
    await del(`link:${code}`);
    return watch(chat, link.wallet);
  }
  if (BASE58.test(text)) return addressMessage(chat, text);
  if (command === "/help") return send(chat, HELP);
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
  if (command === "/list") {
    const sub = await getSub(chat);
    if (!sub.wallets.length) return send(chat, "You're not watching any wallet. Paste an address to check it, then tap 🔔 Watch.");
    return send(
      chat,
      `Watching ${sub.wallets.length} wallet${sub.wallets.length > 1 ? "s" : ""}:\n${sub.wallets.map((w) => `• <code>${w}</code>`).join("\n")}`,
      sub.wallets.map((w) => [
        { text: `📋 ${short(w)}`, callback_data: `r:${w}` },
        { text: "🔕 Stop", callback_data: `u:${w}` },
      ]),
    );
  }
  if (command === "/stop") {
    const sub = await getSub(chat);
    for (const w of sub.wallets) {
      await del(`seen:${chat}:${w}`);
      await del(`hold:${chat}:${w}`);
    }
    await del(`sub:${chat}`);
    await srem("subs", chat);
    return send(chat, "Alerts stopped. Paste a wallet address any time to start again.");
  }
  return send(chat, "Paste a Solana wallet address for a full risk report, or a token address to check it before you buy. /help for more.");
}

export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || request.headers.get("x-telegram-bot-api-secret-token") !== secret) return new Response("forbidden", { status: 403 });
  const update = (await request.json().catch(() => null)) as Update | null;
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
