// GET /api/cron (with Authorization: Bearer <CRON_SECRET>) → checks every watched wallet and sends new alerts.
// Called every 10 minutes by cron-job.org, with GitHub Actions (.github/workflows/watch.yml) and a daily
// Vercel Cron as backups.
//
// The scheduler gets an answer straight away and the check finishes in the background (next/server
// `after`), so a scheduler's own timeout (cron-job.org: 30 s) never cuts a run short. A short lock
// keeps two schedulers that fire together from running the same check twice. Add ?wait=1 to wait for
// the result (for debugging).
import { after } from "next/server";
import { runWatch } from "@/lib/alerts";
import { setOnce, storeConfigured } from "@/lib/store";
import { telegramConfigured } from "@/lib/telegram";

export const maxDuration = 60;
const BUDGET_MS = 45_000; // leaves time to finish the last alert and write the public log within 60 s

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new Response("forbidden", { status: 403 });
  if (!storeConfigured() || !telegramConfigured()) return Response.json({ ok: false, error: "Alerts aren't configured." }, { status: 503 });
  const ua = request.headers.get("user-agent") ?? "";
  const source = /cron-job\.org/i.test(ua) ? "cron-job.org" : /vercel-cron/i.test(ua) ? "Vercel Cron" : /github-actions/i.test(ua) ? "GitHub Actions" : "manual";
  if (!(await setOnce("watch:lock", 55).catch(() => true))) return Response.json({ ok: true, skipped: "A check is already running." });
  if (new URL(request.url).searchParams.get("wait") === "1") return Response.json({ ok: true, ...(await runWatch(BUDGET_MS, source)) });
  after(() => runWatch(BUDGET_MS, source).catch((err) => console.error("watch run failed", err)));
  return Response.json({ ok: true, started: true, source }, { status: 202 });
}
