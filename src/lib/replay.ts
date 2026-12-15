// A trailing-high policy, deliberately independent of the current token profile.
export type Day = { t: number; close: number; volume: number };
export function simulate(
  days: Day[],
  threshold: number,
  stake: number,
  cost: number,
) {
  let high = 0,
    first = -1;
  return days.map(({ close, t, volume }, i) => {
    high = Math.max(high, close);
    const loss = 100 * (1 - close / high);
    if (first < 0 && loss >= threshold - 1e-8) first = i;
    const hold = (stake * close) / days[0].close;
    // Observe the trigger at the close, then use the following close as a proxy.
    const sold = first >= 0 && i > first;
    const exit = sold
      ? ((stake * days[first + 1].close) / days[0].close) * (1 - cost / 100)
      : null;
    return { t, volume, close, hold, exit, loss, first };
  });
}
