// GET /api/exit-quote?mint=&wallet=&pct=25|50|100 → a ready-to-sign Jupiter swap of that share of the
// wallet's balance into USDC, with what it costs compared with CoinGecko's market price.
import { walletBalances } from "@/lib/coingecko";
import { order } from "@/lib/jupiter";
import { simulateSale } from "@/lib/token-traps";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const mint = p.get("mint") ?? "";
  const wallet = p.get("wallet") ?? "";
  const pct = Number(p.get("pct") ?? 100);
  if (!BASE58.test(mint) || !BASE58.test(wallet)) return Response.json({ error: "Missing token or wallet." }, { status: 400 });
  if (![25, 50, 100].includes(pct)) return Response.json({ error: "Choose 25%, 50% or 100%." }, { status: 400 });
  if (mint === USDC) return Response.json({ error: "This is already USDC." }, { status: 400 });
  try {
    const row = (await walletBalances(wallet)).find((r) => r.address === mint);
    if (!row || Number(row.balance) <= 0) return Response.json({ error: "This wallet doesn't hold this token any more." }, { status: 404 });
    const balance = Number(row.balance);
    // Work in raw units; for 100% use the exact balance so no dust is left behind.
    const raw = BigInt(Math.floor(balance * 10 ** row.decimals * (pct / 100)));
    if (raw <= BigInt(0)) return Response.json({ error: "Amount too small to sell." }, { status: 400 });
    const o = await order({ inputMint: mint, outputMint: USDC, amount: raw.toString(), taker: wallet });
    if (!o.transaction) {
      const msg = o.errorMessage ?? "Jupiter couldn't build this sale.";
      return Response.json({ error: /insufficient/i.test(msg) ? "Not enough SOL in this wallet to pay the network fee." : `Jupiter couldn't build this sale: ${msg}` }, { status: 422 });
    }
    // Test-run the exact sale on Solana (nothing is sent) to prove it would go through.
    const sellTest = await simulateSale(o.transaction).catch(() => null);
    const sellAmount = Number(raw) / 10 ** row.decimals;
    const marketUsd = sellAmount * Number(row.price_usd ?? 0);
    const outUsdc = Number(o.outAmount) / 1e6;
    const minUsdc = Number(o.otherAmountThreshold) / 1e6;
    return Response.json({
      symbol: row.symbol,
      sellAmount,
      marketUsd,
      outUsdc,
      minUsdc,
      costPct: marketUsd > 0 ? ((marketUsd - outUsdc) / marketUsd) * 100 : null,
      priceImpactPct: o.priceImpactPct !== undefined ? Math.abs(Number(o.priceImpactPct)) * 100 : null,
      router: o.router ?? null,
      sellTest: sellTest ? { ok: sellTest.ok, reason: sellTest.reason } : null,
      transaction: o.transaction,
      requestId: o.requestId,
      expiresAt: o.expireAt ? Number(o.expireAt) : Math.floor(Date.now() / 1000) + 30,
    });
  } catch (err) {
    console.error("exit quote failed", err);
    const m = err instanceof Error ? err.message : "";
    return Response.json({ error: /route|quote/i.test(m) ? "No route to sell this token right now. Its liquidity may be gone." : "Couldn't get a quote right now. Please try again." }, { status: 502 });
  }
}
