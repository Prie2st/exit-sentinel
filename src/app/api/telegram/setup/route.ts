// GET /api/telegram/setup (with Authorization: Bearer <CRON_SECRET>) → points the bot's webhook at this
// deployment and sets its command menu. Run once after deploying.
import { tg } from "@/lib/telegram";

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new Response("forbidden", { status: 403 });
  const app = (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");
  await tg("setWebhook", { url: `${app}/api/telegram`, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message"] });
  await tg("setMyCommands", {
    commands: [
      { command: "status", description: "Check my wallets now" },
      { command: "list", description: "Wallets I'm watching" },
      { command: "stop", description: "Stop all alerts" },
    ],
  });
  return Response.json({ ok: true, webhook: `${app}/api/telegram` });
}
