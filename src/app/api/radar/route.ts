import { radar } from "@/lib/radar";
export const maxDuration = 60;
export async function GET() {
  try {
    return Response.json(await radar(), {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
      },
    });
  } catch {
    return Response.json(
      { error: "Market data is unavailable." },
      { status: 502 },
    );
  }
}
