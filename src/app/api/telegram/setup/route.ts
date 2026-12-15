// GET /api/telegram/setup (with Authorization: Bearer <CRON_SECRET>) → points the bot's webhook at this
// deployment and sets its command menu. Run once after deploying.
import { tg } from "@/lib/telegram";

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new Response("forbidden", { status: 403 });
  const app = (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");
  await tg("setWebhook", { url: `${app}/api/telegram`, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"] });
  await tg("setMyCommands", {
    commands: [
      { command: "menu", description: "🛡 All options as buttons" },
      { command: "tokens", description: "👁 Tokens I'm watching" },
      { command: "list", description: "🔔 Wallets I'm watching" },
      { command: "status", description: "🔄 Re-check my wallets now" },
      { command: "settings", description: "⚙️ Alert settings" },
      { command: "help", description: "❓ How it works" },
      { command: "stop", description: "🛑 Stop all alerts" },
    ],
  });
  // The chat's Menu button opens that command list.
  await tg("setChatMenuButton", { menu_button: { type: "commands" } });
  await tg("setMyName", { name: "Exit Sentinel" }).catch(() => {}); // rate-limited by Telegram if repeated
  // Shown on the empty chat before someone taps Start (max 512 characters).
  await tg("setMyDescription", {
    description:
      "🛡 Exit Sentinel watches the Solana tokens you hold and tells you when to get out.\n\n🔎 Paste a token: its history and every warning sign, before you buy.\n📋 Paste a wallet: a risk report on every token, then alerts when one turns dangerous.\n🚪 Get out: a tested exit to USDC, signed in your own wallet.\n\nRead-only. Never asks for keys. Data by CoinGecko API.",
  });
  // Shown on the bot's profile and when it's shared (max 120 characters).
  await tg("setMyShortDescription", { short_description: "Watches your Solana tokens and tells you when to get out. Data by CoinGecko API." });
  return Response.json({ ok: true, webhook: `${app}/api/telegram` });
}
