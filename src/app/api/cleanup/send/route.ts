// POST /api/cleanup/send { signedTransaction } → sends the wallet-signed cleanup to Solana and waits for it.
import { sendAndConfirm } from "@/lib/cleanup";

export const maxDuration = 60;

export async function POST(request: Request) {
  const { signedTransaction } = (await request.json().catch(() => ({}))) as { signedTransaction?: string };
  if (!signedTransaction) return Response.json({ error: "Missing transaction." }, { status: 400 });
  try {
    return Response.json(await sendAndConfirm(signedTransaction));
  } catch (err) {
    console.error("cleanup send failed", err);
    const m = err instanceof Error ? err.message : "";
    return Response.json({ ok: false, error: /insufficient/i.test(m) ? "Not enough SOL to pay the network fee." : "Solana didn't accept the transaction. Nothing was changed." }, { status: 502 });
  }
}
