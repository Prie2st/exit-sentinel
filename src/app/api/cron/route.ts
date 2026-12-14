// GET /api/cron (with Authorization: Bearer <CRON_SECRET>) → checks every watched wallet and sends new alerts.
// Called every 10 minutes by the GitHub Actions workflow in .github/workflows/watch.yml (and daily by Vercel Cron).
import { runWatch } from "@/lib/alerts";
import { storeConfigured } from "@/lib/store";
import { telegramConfigured } from "@/lib/telegram";

export const maxDuration = 60;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new Response("forbidden", { status: 403 });
  if (!storeConfigured() || !telegramConfigured()) return Response.json({ ok: false, error: "Alerts aren't configured." }, { status: 503 });
  const ua = request.headers.get("user-agent") ?? "";
  const source = /cron-job\.org/i.test(ua) ? "cron-job.org" : /vercel-cron/i.test(ua) ? "Vercel Cron" : /github-actions/i.test(ua) ? "GitHub Actions" : "manual";
  return Response.json({ ok: true, ...(await runWatch(50_000, source)) });
}
