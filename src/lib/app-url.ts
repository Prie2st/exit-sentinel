// Prefer the production domain supplied by Vercel after a domain change.
// Previews and self-hosted deployments keep their own configured URL.
export function appOrigin(env: Record<string, string | undefined> = process.env) {
  const host = env.VERCEL_PROJECT_PRODUCTION_URL;
  if (env.VERCEL_ENV === "production" && host) return `https://${host}`;
  return (env.APP_URL || "").replace(/\/+$/, "");
}

export const APP_URL = appOrigin();
