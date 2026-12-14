// GET /api/telegram/setup (with Authorization: Bearer <CRON_SECRET>) → points the bot's webhook at this
// deployment and sets its command menu. Run once after deploying.
import { tg } from "@/lib/telegram";

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new Response("forbidden", { status: 403 });
  const app = (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");
  await tg("setWebhook", { url: `${app}/api/telegram`, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"] });
  await tg("setMyCommands", {
    commands: [
      { command: "help", description: "What I can do" },
      { command: "status", description: "Check my watched wallets now" },
      { command: "list", description: "Wallets I'm watching" },
      { command: "tokens", description: "Tokens I'm watching" },
      { command: "drop", description: "Price-drop alert level" },
      { command: "digest", description: "Morning digest on/off/hour" },
      { command: "stop", description: "Stop all alerts" },
    ],
  });
  return Response.json({ ok: true, webhook: `${app}/api/telegram` });
}
