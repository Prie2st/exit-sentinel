import type { PoolTrade } from "./coingecko";
export type Funding = { source: string; tx: string };
export type NodeData = {
  address: string;
  pct: number | null;
  creator: boolean;
  sales: PoolTrade[];
  funding: Funding[] | null;
};
export function connections(nodes: NodeData[]) {
  return nodes.flatMap((a, i) =>
    nodes.slice(i + 1).flatMap((b, k) => {
      const shared = a.funding?.find((f) =>
        b.funding?.some((g) => g.source === f.source),
      );
      const direct =
        a.funding?.find((f) => f.source === b.address) ??
        b.funding?.find((f) => f.source === a.address);
      const sale = a.sales.find((s) =>
        b.sales.some(
          (t) =>
            s.tx !== t.tx &&
            Math.abs(Date.parse(t.at) - Date.parse(s.at)) <= 300000,
        ),
      );
      if (!shared && !direct && !sale) return [];
      return [
        {
          i,
          j: i + k + 1,
          shared: shared?.source,
          direct: direct?.tx,
          sale: sale?.tx,
        },
      ];
    }),
  );
}
