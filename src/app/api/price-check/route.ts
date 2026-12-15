// GET /api/price-check?input=<mint|SOL|USDC>&output=<mint|SOL|USDC>&amount=<input tokens>[&warnPct=1&blockPct=3]
// → { decision: "allow" | "warn" | "block", reason, gapPct, ... }: a live Jupiter quote compared with
// CoinGecko's on-chain market price, for bots and AI agents to call before they swap.
import { priceCheck } from "@/lib/price-check";

export const maxDuration = 60;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };

export function OPTIONS() {
  return new Response(null, { headers: CORS });
}

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const num = (k: string) => (p.get(k) !== null ? Number(p.get(k)) : undefined);
  try {
    const r = await priceCheck({ input: p.get("input") ?? "", output: p.get("output") ?? "", amount: Number(p.get("amount")), warnPct: num("warnPct"), blockPct: num("blockPct") });
    return Response.json(r, { headers: CORS });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Price check failed." }, { status: 400, headers: CORS });
  }
}
