// POST /api/alerts/link { wallet } → a one-time Telegram link that connects this wallet to the user's chat.
import { setJson, storeConfigured } from "@/lib/store";
import { BOT_USERNAME, telegramConfigured } from "@/lib/telegram";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function POST(request: Request) {
  if (!storeConfigured() || !telegramConfigured()) return Response.json({ error: "Alerts aren't set up on this deployment yet." }, { status: 503 });
  const { wallet } = (await request.json().catch(() => ({}))) as { wallet?: string };
  if (!BASE58.test(wallet ?? "")) return Response.json({ error: "That doesn't look like a Solana wallet address." }, { status: 400 });
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  const code = Buffer.from(bytes).toString("base64url"); // 12 chars, valid in Telegram /start payloads
  await setJson(`link:${code}`, { wallet }, 3600);
  return Response.json({ url: `https://t.me/${BOT_USERNAME}?start=${code}` });
}
