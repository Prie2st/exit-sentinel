// GET /api/scan?wallet=<address> → every token the wallet holds, rated for exit risk with evidence.
import { scanWallet } from "@/lib/risk";
import { ApiError } from "@/lib/coingecko";

export const maxDuration = 120;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(request: Request) {
  const wallet = (new URL(request.url).searchParams.get("wallet") ?? "").trim();
  if (!BASE58.test(wallet)) return Response.json({ error: "That doesn't look like a Solana wallet address." }, { status: 400 });
  try {
    return Response.json(await scanWallet(wallet));
  } catch (err) {
    console.error("scan failed", err);
    const msg = err instanceof ApiError && err.status === 429 ? "Too many requests right now. Please try again in a minute." : "Couldn't scan this wallet right now. Please try again.";
    return Response.json({ error: msg }, { status: 502 });
  }
}
