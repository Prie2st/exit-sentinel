import type { Action } from "./verdict";

export const hour = 3600000;
export const windows = [1, 6, 24];
export type Call = {
  mint: string;
  symbol: string;
  at: number;
  action: Action;
  by: "ai" | "rules";
  signal: string;
  kind: "risk" | "drop";
  price: number | null;
  samples: Record<number, { at: number; change: number }>;
  worst?: number;
  firstFall?: number;
};
export function sampleCall(c: Call, price: number, at: number) {
  const elapsed = at - c.at;
  if (
    !c.price ||
    !(price > 0) ||
    !Number.isFinite(price) ||
    elapsed < 0 ||
    elapsed > 24.5 * hour
  )
    return c;
  const change = 100 * (price / c.price - 1);
  const next = { ...c, samples: { ...c.samples } };
  if (elapsed <= 24 * hour) {
    next.worst = Math.min(c.worst ?? 0, change);
    if (change <= -10 + 1e-8 && !next.firstFall) next.firstFall = at;
  }
  for (const h of windows)
    if (
      !next.samples[h] &&
      elapsed >= h * hour &&
      elapsed <= h * hour + hour / 2
    )
      next.samples[h] = { at, change };
  return next;
}
export function scores(calls: Call[]) {
  const completed = calls.filter((c) => c.samples[24]);
  const hits = completed.filter((c) => c.samples[24].change <= -10 + 1e-8);
  const early = completed.filter((c) => c.firstFall);
  return {
    n: completed.length,
    hits: hits.length,
    rate: completed.length ? (100 * hits.length) / completed.length : null,
    meanWorst: completed.length
      ? completed.reduce(
          (s, c) => s + Math.min(c.worst ?? 0, c.samples[24].change),
          0,
        ) / completed.length
      : null,
    lead: early.length
      ? early.reduce((s, c) => s + (c.firstFall! - c.at) / hour, 0) /
        early.length
      : null,
  };
}
