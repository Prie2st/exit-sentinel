// GET /api/alerts/status → whether alerts are set up on this deployment.
// `storageVars` lists only the NAMES of storage-related settings (never values),
// to help diagnose a deployment where storage isn't detected.
import { storeConfigured } from "@/lib/store";
import { BOT_USERNAME, telegramConfigured } from "@/lib/telegram";

export function GET() {
  const storageVars = Object.keys(process.env).filter((k) => /REDIS|KV_|UPSTASH/i.test(k)).sort();
  return Response.json({
    enabled: storeConfigured() && telegramConfigured(),
    bot: BOT_USERNAME || null,
    storage: storeConfigured(),
    telegram: telegramConfigured(),
    storageVars,
  });
}
