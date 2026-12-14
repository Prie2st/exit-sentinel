// GET  /api/cleanup?wallet=  → approvals to revoke and empty token accounts to close (read from Solana)
// POST /api/cleanup { wallet } → one ready-to-sign transaction doing the next batch, already simulated
import { buildCleanupTx, scanCleanup } from "@/lib/cleanup";
import { simulateSale } from "@/lib/token-traps";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(request: Request) {
  const wallet = new URL(request.url).searchParams.get("wallet") ?? "";
  if (!BASE58.test(wallet)) return Response.json({ error: "That doesn't look like a Solana wallet address." }, { status: 400 });
  try {
    return Response.json(await scanCleanup(wallet));
  } catch (err) {
    console.error("cleanup scan failed", err);
    return Response.json({ error: "Couldn't read this wallet from Solana right now. Please try again." }, { status: 502 });
  }
}

export async function POST(request: Request) {
  const { wallet } = (await request.json().catch(() => ({}))) as { wallet?: string };
  if (!wallet || !BASE58.test(wallet)) return Response.json({ error: "Connect a wallet first." }, { status: 400 });
  try {
    const built = await buildCleanupTx(wallet, await scanCleanup(wallet, false));
    if (!built) return Response.json({ error: "Nothing to clean up: no approvals and no empty accounts." }, { status: 404 });
    // Check it on Solana before asking the user to sign.
    const test = await simulateSale(built.transaction).catch(() => null);
    if (test && !test.ok) return Response.json({ error: "This cleanup failed when tested on Solana, so we didn't ask you to sign it." }, { status: 422 });
    return Response.json(built);
  } catch (err) {
    console.error("cleanup build failed", err);
    return Response.json({ error: "Couldn't build the cleanup right now. Please try again." }, { status: 502 });
  }
}
