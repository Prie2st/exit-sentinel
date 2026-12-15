// GET /api/memo?mint=<address> → a due-diligence memo on one token: every figure cited to its source.
import { writeMemo } from "@/lib/memo";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(request: Request) {
  const mint = (new URL(request.url).searchParams.get("mint") ?? "").trim();
  if (!BASE58.test(mint)) return Response.json({ error: "That doesn't look like a Solana token address." }, { status: 400 });
  try {
    return Response.json(await writeMemo(mint));
  } catch (err) {
    console.error("memo failed", err);
    return Response.json({ error: "Couldn't write a memo for this token right now. Please try again." }, { status: 502 });
  }
}
