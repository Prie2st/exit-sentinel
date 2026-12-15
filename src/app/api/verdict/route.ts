// GET /api/verdict?mint=<address> → the agent's call on a token: get out now, watch closely, or no action, with its reason.
import { explainMove } from "@/lib/explain";
import { scanToken } from "@/lib/risk";
import { agentVerdict } from "@/lib/verdict";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(request: Request) {
  const mint = (new URL(request.url).searchParams.get("mint") ?? "").trim();
  if (!BASE58.test(mint)) return Response.json({ error: "That doesn't look like a Solana token address." }, { status: 400 });
  try {
    const t = await scanToken(mint);
    const ex = await explainMove(t).catch(() => null);
    return Response.json(await agentVerdict(t, ex));
  } catch (err) {
    console.error("verdict failed", err);
    return Response.json({ error: "Couldn't decide on this token right now." }, { status: 502 });
  }
}
