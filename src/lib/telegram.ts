// Telegram Bot API (server only). The bot is created by the app owner with @BotFather.

import "server-only";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
export const BOT_USERNAME = process.env.TELEGRAM_BOT_USERNAME || "";
export const telegramConfigured = () => Boolean(TOKEN && BOT_USERNAME);

export async function tg<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
  if (!TOKEN) throw new Error("TELEGRAM_BOT_TOKEN is not set.");
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!j.ok) throw new Error(j.description ?? `Telegram error ${res.status}`);
  return j.result as T;
}

/** Escape text for Telegram's HTML parse mode. */
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export type Button = { text: string; url?: string; callback_data?: string };

/** Send an HTML message, optionally with rows of inline buttons under it. */
export function send(chatId: string | number, html: string, buttons?: Button[][]) {
  return tg("sendMessage", {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    ...(buttons?.length ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}

/** Show "typing…" while a scan runs. */
export const typing = (chatId: string | number) => tg("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
