// POST /api/execute { signedTransaction, requestId } → Jupiter lands the signed sale.
import { execute } from "@/lib/jupiter";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { signedTransaction, requestId } = (await request.json()) as { signedTransaction?: string; requestId?: string };
    if (!signedTransaction || !requestId) return Response.json({ error: "Missing transaction." }, { status: 400 });
    const r = await execute(signedTransaction, requestId);
    if (r.status !== "Success") return Response.json({ ok: false, signature: r.signature ?? null, error: r.error ?? "The sale didn't go through. Nothing was sold." });
    return Response.json({ ok: true, signature: r.signature, receivedRaw: r.outputAmountResult ?? null });
  } catch (err) {
    console.error("execute failed", err);
    return Response.json({ ok: false, error: "Couldn't reach Jupiter to land the sale. Nothing was sold; please try again." }, { status: 502 });
  }
}
