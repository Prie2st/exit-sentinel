// Telegram plumbing for the bot's screens: edit a message in place (so menus don't
// flood the chat), send branded PNGs, keep a small per-chat session in Redis, and
// drop duplicate webhook deliveries. Nothing here is kept in memory between requests.

import "server-only";
import { getJson, setJson, setOnce } from "./store";
import { tg, type Button } from "./telegram";

export type Screen = { html: string; buttons?: Button[][] };

/** Per-chat context: the last token and wallet looked at, and what the bot is waiting for. */
export type Session = {
  mint?: string;
  wallet?: string;
  awaiting?: "forensics" | "report" | "exit-wallet" | "exit-custom" | "dd" | "ask";
  exit?: { wallet: string; mint: string; symbol: string };
  exitWallet?: string;
  picks?: { mint: string; symbol: string; balance: number; decimals: number; priceUsd: number | null; valueUsd: number | null }[];
  replay?: { i: number; threshold: number; stake: number; cost: number; day: number | null };
  radar?: { page: number; filter: string };
  policyDraft?: { drop: number; liquidity: number; creator: number; cost: number };
};

const SESSION_TTL = 24 * 3600;
export const getSession = async (chat: string): Promise<Session> => (await getJson<Session>(`sess:${chat}`).catch(() => null)) ?? {};
export async function setSession(chat: string, patch: Partial<Session>) {
  const next = { ...(await getSession(chat)), ...patch };
  await setJson(`sess:${chat}`, next, SESSION_TTL).catch(() => {});
  return next;
}

/** True the first time an update id is seen; Telegram retries deliveries it thinks failed. */
export const firstDelivery = (updateId: number) => setOnce(`tgupd:${updateId}`, 3600).catch(() => true);

// Telegram limits: 4,096 characters per message, 1,024 per photo caption, 64 bytes of callback data.
export const MAX_TEXT = 4096;
export const MAX_CAPTION = 1024;
export const MAX_CALLBACK = 64;
export const fitsCallback = (data: string) => new TextEncoder().encode(data).length <= MAX_CALLBACK;

/** Keep only buttons Telegram will accept (callback data within 64 bytes). */
export function cleanButtons(rows: Button[][] = []): Button[][] {
  return rows.map((r) => r.filter((b) => b.url || (b.callback_data && fitsCallback(b.callback_data)))).filter((r) => r.length);
}

const keyboard = (rows?: Button[][]) => (rows?.length ? { reply_markup: { inline_keyboard: cleanButtons(rows) } } : {});

/** Show a screen: edit the message the button was on, or send a new one. */
export async function show(chat: string, s: Screen, messageId?: number) {
  const html = s.html.length > MAX_TEXT ? s.html.slice(0, MAX_TEXT - 2) + "…" : s.html;
  const body = { chat_id: chat, text: html, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...keyboard(s.buttons) };
  if (messageId) {
    try {
      await tg("editMessageText", { ...body, message_id: messageId });
      return;
    } catch (err) {
      // Pressing the same button twice leaves the text unchanged; that's fine.
      if (err instanceof Error && /not modified/i.test(err.message)) return;
      // Older messages (or photos) can't be edited: send a fresh one.
    }
  }
  try {
    await tg("sendMessage", body);
  } catch (err) {
    // If Telegram rejects the formatting, still deliver the content as plain text.
    if (!(err instanceof Error && /parse entities|unsupported start tag|can't find end/i.test(err.message))) throw err;
    console.error("telegram html rejected", err.message);
    const plain = html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    await tg("sendMessage", { ...body, text: plain, parse_mode: undefined });
  }
}

/** Send a PNG (rendered on the server) with a caption and buttons. */
export async function sendPng(chat: string, png: ArrayBuffer, caption: string, buttons?: Button[][], filename = "outpost.png") {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set.");
  const form = new FormData();
  form.set("chat_id", chat);
  form.set("caption", caption.length > MAX_CAPTION ? caption.slice(0, MAX_CAPTION - 1) + "…" : caption);
  form.set("parse_mode", "HTML");
  form.set("photo", new Blob([png], { type: "image/png" }), filename);
  if (buttons?.length) form.set("reply_markup", JSON.stringify({ inline_keyboard: cleanButtons(buttons) }));
  const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
  const j = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
  if (!j.ok) throw new Error(j.description ?? `Telegram error ${res.status}`);
}

/** Show "uploading a photo…" while an image renders. */
export const uploading = (chat: string) => tg("sendChatAction", { chat_id: chat, action: "upload_photo" }).catch(() => {});

// ---- Navigation ----
export const HOME: Button = { text: "🏠 Home", callback_data: "nav:home" };
export const back = (to: string, label = "⬅️ Back"): Button => ({ text: label, callback_data: `nav:${to}` });
export const CANCEL: Button = { text: "✖️ Cancel", callback_data: "nav:cancel" };
/** Breadcrumb line, e.g. "Outpost › Research › Market Radar". */
export const crumbs = (...parts: string[]) => `<i>${["Outpost", ...parts].join(" › ")}</i>`;
