import { investigate } from "@/lib/forensics";
export const maxDuration = 60;
export async function GET(request: Request) {
  const mint = new URL(request.url).searchParams.get("mint") ?? "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return Response.json({ error: "Invalid mint" }, { status: 400 });
  try {
    const { nodes, trades } = await investigate(mint);
    return Response.json({ nodes, trades }, { headers: { "Cache-Control": "public, s-maxage=300" } });
  } catch {
    return Response.json({ error: "Could not load holder data. Try again later." }, { status: 502 });
  }
}
