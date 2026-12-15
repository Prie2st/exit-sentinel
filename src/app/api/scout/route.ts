// GET /api/scout → today's new-pool brief: Solana pools opened in the last 24h that pass Outpost's checks, and why the rest were dropped.
import { cachedScout } from "@/lib/scout";

export const maxDuration = 60;

export async function GET() {
  try {
    return Response.json(await cachedScout(), { headers: { "access-control-allow-origin": "*" } });
  } catch (err) {
    console.error("scout failed", err);
    return Response.json({ error: "Couldn't screen new pools right now." }, { status: 502 });
  }
}
