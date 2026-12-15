// Small pure calculations for the token check (no network, easy to test).

/**
 * "Already ran": how many times the price has moved since the token's first trade.
 * Only answered when the candles actually reach back to the launch (within 2 days of
 * the first pool), otherwise we'd be measuring from an arbitrary later day.
 * Candles: [unixSeconds, open, high, low, close, volume], any order.
 */
export function alreadyRan(candles: number[][], firstSeenIso: string | null, priceNow: number | null): { firstPrice: number; date: string; multiple: number } | null {
  if (!candles.length || !priceNow || !firstSeenIso) return null;
  const first = candles.reduce((a, b) => (b[0] < a[0] ? b : a));
  const launch = Date.parse(firstSeenIso);
  if (!Number.isFinite(launch) || first[0] * 1000 - launch > 2 * 86400_000) return null;
  const firstPrice = first[1] > 0 ? first[1] : first[4];
  if (!(firstPrice > 0)) return null;
  return { firstPrice, date: new Date(first[0] * 1000).toISOString(), multiple: priceNow / firstPrice };
}

/** "12×", "1.8×" or "−72%" style wording for a price multiple. */
export function multipleText(multiple: number): string {
  if (multiple >= 10) return `${Math.round(multiple).toLocaleString("en-US")}×`;
  if (multiple >= 1.05) return `${multiple.toFixed(1)}×`;
  if (multiple > 0.95) return "about the same";
  return `−${Math.round((1 - multiple) * 100)}%`;
}

/**
 * From sell quotes at increasing sizes, the largest size (USD) whose extra cost,
 * beyond what the smallest sale costs (pool fees), stays within `extraPct`.
 * quotes: [{ usd, outPerUsd }] where outPerUsd = USDC received per $1 of market value.
 * Interpolates (in log size) between the last size that passed and the first that failed.
 */
export function maxFromQuotes(quotes: { usd: number; outPerUsd: number }[], extraPct = 2): { maxUsd: number; capped: boolean } | null {
  const q = quotes.filter((x) => x.outPerUsd > 0).sort((a, b) => a.usd - b.usd);
  if (q.length < 2) return null;
  const base = q[0].outPerUsd;
  const extra = (x: { outPerUsd: number }) => (1 - x.outPerUsd / base) * 100;
  let ok = q[0];
  for (const x of q.slice(1)) {
    const e = extra(x);
    if (e <= extraPct) {
      ok = x;
      continue;
    }
    const e0 = extra(ok);
    const t = e > e0 ? (extraPct - e0) / (e - e0) : 0;
    const maxUsd = Math.exp(Math.log(ok.usd) + t * (Math.log(x.usd) - Math.log(ok.usd)));
    return { maxUsd, capped: false };
  }
  return { maxUsd: ok.usd, capped: true }; // even the largest size tested stayed cheap
}
