// GET /api/report-card?mint=<address> → the shareable PNG token report (public market and on-chain data only).
import { buildReport } from "@/lib/bot-features";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(request: Request) {
  const mint = (new URL(request.url).searchParams.get("mint") ?? "").trim();
  if (!BASE58.test(mint)) return Response.json({ error: "That doesn't look like a Solana token address." }, { status: 400 });
  try {
    const { png } = await buildReport(mint);
    return new Response(png, { headers: { "content-type": "image/png", "cache-control": "public, s-maxage=600, stale-while-revalidate=300" } });
  } catch (err) {
    console.error("report card failed", err);
    return Response.json({ error: "Couldn't build the report right now." }, { status: 502 });
  }
}
