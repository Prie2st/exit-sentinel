// GET /api/profile?mint= → everything CoinGecko knows about a token, plus the risk scan ("check before you buy").
import { tokenProfile } from "@/lib/token-profile";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(request: Request) {
  const mint = new URL(request.url).searchParams.get("mint") ?? "";
  if (!BASE58.test(mint)) return Response.json({ error: "That doesn't look like a Solana token address." }, { status: 400 });
  try {
    const p = await tokenProfile(mint);
    if (!p.market.pools && !p.history.daily.length && p.risk.error) return Response.json({ error: "CoinGecko has no data for this address. Check that it's a token (not a wallet) on Solana." }, { status: 404 });
    return Response.json(p);
  } catch (err) {
    console.error("profile failed", err);
    return Response.json({ error: "Couldn't check this token right now. Please try again." }, { status: 502 });
  }
}
