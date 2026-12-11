// GET /api/token?mint=<address>[&wallet=<address>] → risk signals for one token (with your position if a wallet is given).
import { scanToken } from "@/lib/risk";
import { walletBalances } from "@/lib/coingecko";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const mint = (p.get("mint") ?? "").trim();
  const wallet = (p.get("wallet") ?? "").trim();
  if (!BASE58.test(mint)) return Response.json({ error: "That doesn't look like a Solana token address." }, { status: 400 });
  try {
    const row = BASE58.test(wallet) ? (await walletBalances(wallet)).find((r) => r.address === mint) : undefined;
    return Response.json(await scanToken(mint, row));
  } catch (err) {
    console.error("token scan failed", err);
    return Response.json({ error: "Couldn't check this token right now. Please try again." }, { status: 502 });
  }
}
