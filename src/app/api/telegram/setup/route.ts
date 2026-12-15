// GET /api/telegram/setup (with Authorization: Bearer <CRON_SECRET>) → points the bot's webhook at this
// deployment and sets its command menu. Run once after deploying.
import { APP_URL } from "@/lib/app-url";
import { tg } from "@/lib/telegram";

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new Response("forbidden", { status: 403 });
  const app = APP_URL || new URL(request.url).origin;
  await tg("setWebhook", { url: `${app}/api/telegram`, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"] });
  await tg("setMyCommands", {
    commands: [
      { command: "menu", description: "🛡 Home: every Outpost tool" },
      { command: "radar", description: "📡 Market Radar: new Solana pools" },
      { command: "exit", description: "🚪 Exit intelligence: what you'd really get" },
      { command: "report", description: "🖼 Shareable image report for a token" },
      { command: "forensics", description: "🕸 Who funded and sold with the top holders" },
      { command: "memo", description: "📝 Due-diligence memo on a token" },
      { command: "replay", description: "⏪ Replay a real crash with Outpost's warnings" },
      { command: "performance", description: "📈 Did Outpost's warnings come true?" },
      { command: "policy", description: "🛡 Protection policy and alert thresholds" },
      { command: "ask", description: "🤖 Ask about the last token I checked" },
      { command: "scout", description: "🔭 New pools that pass the checks" },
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
  await tg("setMyName", { name: "Outpost" }).catch(() => {}); // rate-limited by Telegram if repeated
  // Shown on the empty chat before someone taps Start (max 512 characters).
  await tg("setMyDescription", {
    description:
      "🛡 Outpost watches the Solana tokens you hold and tells you when to get out.\n\n🔎 Paste a token: its history and every warning sign, before you buy.\n📋 Paste a wallet: a risk report on every token, then alerts when one turns dangerous.\n🚪 Get out: a tested exit to USDC, signed in your own wallet.\n\nRead-only. Never asks for keys. Data by CoinGecko API.",
  });
  // Shown on the bot's profile and when it's shared (max 120 characters).
  await tg("setMyShortDescription", { short_description: "Watches your Solana tokens and tells you when to get out. Data by CoinGecko API." });
  const me = await tg<{ username?: string }>("getMe", {}).catch(() => null); // which bot this deployment's token belongs to
  return Response.json({ ok: true, bot: me?.username ?? null, webhook: `${app}/api/telegram` });
}
