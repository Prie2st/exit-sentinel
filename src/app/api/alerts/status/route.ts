// GET /api/alerts/status → whether alerts are set up on this deployment.
import { storeConfigured } from "@/lib/store";
import { BOT_USERNAME, telegramConfigured } from "@/lib/telegram";

export function GET() {
  return Response.json({
    enabled: storeConfigured() && telegramConfigured(),
    bot: BOT_USERNAME || null,
    storage: storeConfigured(),
    telegram: telegramConfigured(),
  });
}
