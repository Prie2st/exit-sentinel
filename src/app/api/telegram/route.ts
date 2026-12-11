// POST /api/telegram → Telegram webhook. Commands:
//   /start <code>  connect the wallet behind a link from the website
//   <address>      watch another wallet
//   /status        scan now and summarise
//   /list          wallets being watched
//   /stop          stop all alerts
import { scanWallet } from "@/lib/risk";
import { del, getJson, sadd, setJson, srem, type Sub } from "@/lib/store";
import { send } from "@/lib/telegram";
import { diff, summaryMessage } from "@/lib/alerts";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_WALLETS = 5;

async function watch(chat: string, wallet: string) {
  const sub = (await getJson<Sub>(`sub:${chat}`)) ?? { wallets: [] };
  if (!sub.wallets.includes(wallet)) {
    if (sub.wallets.length >= MAX_WALLETS) return send(chat, `You're already watching ${MAX_WALLETS} wallets. Send /stop to start over.`);
    sub.wallets.push(wallet);
  }
  await setJson(`sub:${chat}`, sub);
  await sadd("subs", chat);
  const scan = await scanWallet(wallet);
  // Record today's state as the baseline, so later alerts are only about what changes.
  await setJson(`seen:${chat}:${wallet}`, diff(scan.tokens, null).next);
  return send(chat, summaryMessage(wallet, scan.tokens, scan.totalValueUsd));
}

export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || request.headers.get("x-telegram-bot-api-secret-token") !== secret) return new Response("forbidden", { status: 403 });
  const update = (await request.json().catch(() => null)) as { message?: { chat?: { id?: number }; text?: string } } | null;
  const chat = update?.message?.chat?.id ? String(update.message.chat.id) : null;
  const text = (update?.message?.text ?? "").trim();
  if (!chat || !text) return Response.json({ ok: true });

  try {
    if (text.startsWith("/start")) {
      const code = text.split(/\s+/)[1];
      const link = code ? await getJson<{ wallet: string }>(`link:${code}`) : null;
      if (!link) {
        await send(chat, "Hi! I'm Exit Sentinel. Send me a Solana wallet address and I'll message you when a token in it turns dangerous.");
      } else {
        await del(`link:${code}`);
        await watch(chat, link.wallet);
      }
    } else if (BASE58.test(text)) {
      await watch(chat, text);
    } else if (text === "/status") {
      const sub = await getJson<Sub>(`sub:${chat}`);
      if (!sub?.wallets.length) await send(chat, "You're not watching any wallet. Send me an address to start.");
      for (const w of sub?.wallets ?? []) {
        const scan = await scanWallet(w);
        await send(chat, summaryMessage(w, scan.tokens, scan.totalValueUsd));
      }
    } else if (text === "/list") {
      const sub = await getJson<Sub>(`sub:${chat}`);
      await send(chat, sub?.wallets.length ? `Watching:\n${sub.wallets.map((w) => `• <code>${w}</code>`).join("\n")}` : "You're not watching any wallet.");
    } else if (text === "/stop") {
      const sub = await getJson<Sub>(`sub:${chat}`);
      for (const w of sub?.wallets ?? []) await del(`seen:${chat}:${w}`);
      await del(`sub:${chat}`);
      await srem("subs", chat);
      await send(chat, "Alerts stopped. Send a wallet address any time to start again.");
    } else {
      await send(chat, "Send me a Solana wallet address to watch it, or use /status, /list or /stop.");
    }
  } catch (err) {
    console.error("telegram webhook failed", err);
    await send(chat, "Something went wrong on my side. Please try again in a minute.").catch(() => {});
  }
  return Response.json({ ok: true });
}
