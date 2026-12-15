import { newPools } from "./scout";
import { poolTrades, tokenInfo } from "./coingecko";
import { getJson, setJson } from "./store";
type Snapshot = {
  at: number;
  reserve: number;
  change: number;
  holders: number | null;
};
export async function radar() {
  const candidates = (await newPools(10000)).slice(0, 10);
  return Promise.all(
    candidates.map(async ({ mint, symbol, pool }) => {
      const key = "radar:" + pool.address;
      const [info, prev] = await Promise.all([
        tokenInfo(mint).catch(() => null),
        getJson<Snapshot>(key).catch(() => null),
      ]);
      const creator = info?.developer_address;
      const trades = creator
        ? await poolTrades(pool.address, mint).catch(() => null)
        : null;
      const sales = trades?.filter((t) => t.sold && t.from === creator);
      const sold = sales?.reduce((s, t) => s + t.volumeUsd, 0) ?? null;
      const now = {
        at: Date.now(),
        reserve: pool.reserveUsd,
        holders: info?.holders?.count ?? null,
        change: pool.priceChange.h1,
      };
      const prior = prev && now.at - prev.at < 86400000 ? prev : null;
      const delta =
        prior && prior.reserve > 0
          ? 100 * (now.reserve / prior.reserve - 1)
          : null;
      const gain =
        prior && prior.holders != null && now.holders != null
          ? now.holders - prior.holders
          : null;
      if (!prior || now.at - prior.at > 1800000)
        await setJson(key, now, 86400).catch(() => {});
      const labels: string[] = [];
      if (sold) labels.push("Creator sales");
      if (delta !== null && delta <= -15) labels.push("Liquidity loss");
      if (gain && gain > 0 && delta && delta > 0) labels.push("Accumulation");
      if (prior && prior.change <= -10 && now.change >= 0)
        labels.push("Recovery");
      if (pool.tx.h1.sellers > pool.tx.h1.buyers) labels.push("Sell pressure");
      return {
        mint,
        symbol,
        pool,
        sold,
        tx: sales?.[0]?.tx,
        labels,
        delta,
        gain,
        previous: prior?.at,
        at: now.at,
      };
    }),
  );
}
