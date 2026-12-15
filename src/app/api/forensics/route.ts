import { rpc } from "@/lib/solana";
import { tokenInfo, topHolders, tokenPools, poolTrades } from "@/lib/coingecko";
import type { Funding, NodeData } from "@/lib/links";
export const maxDuration = 60;
type Instruction = {
  program: string;
  parsed?: {
    type: string;
    info: { destination: string; source: string; lamports: number };
  };
};
type Tx = { transaction: { message: { instructions: Instruction[] } } };
async function recent(address: string) {
  const sigs = await rpc<{ signature: string; err: unknown }[]>(
    "getSignaturesForAddress",
    [address, { limit: 3 }],
    1,
  );
  const receipts: Funding[] = [];
  for (const { signature: tx, err } of sigs) {
    if (err) continue;
    const parsed = await rpc<Tx | null>(
      "getTransaction",
      [tx, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }],
      1,
    );
    if (!parsed) return null;
    for (const ix of parsed.transaction.message.instructions) {
      const info = ix.parsed?.info;
      if (
        ix.program === "system" &&
        ix.parsed?.type === "transfer" &&
        info?.destination === address &&
        info.lamports > 0 &&
        info.source !== address
      )
        receipts.push({ source: info.source, tx });
    }
  }
  return receipts;
}
export async function GET(request: Request) {
  const mint = new URL(request.url).searchParams.get("mint") ?? "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint))
    return Response.json({ error: "Invalid mint" }, { status: 400 });
  try {
    const [info, holders, pools] = await Promise.all([
      tokenInfo(mint).catch(() => null),
      topHolders(mint, 10),
      tokenPools(mint).catch(() => []),
    ]);
    const creator = info?.developer_address;
    const owners = holders
      .filter(
        (h) => !h.label || !/lp|pool|raydium|orca|meteora|pump/i.test(h.label),
      )
      .slice(0, 5);
    const addresses = Array.from(
      new Set([...(creator ? [creator] : []), ...owners.map((h) => h.address)]),
    );
    const [trades, funds] = await Promise.all([
      pools.length
        ? poolTrades(pools[0].address, mint).catch(() => null)
        : null,
      Promise.all(addresses.map((a) => recent(a).catch(() => null))),
    ]);
    const nodes: NodeData[] = addresses.map((address, i) => ({
      address,
      creator: address === creator,
      pct: owners.find((h) => h.address === address)?.percentage ?? null,
      sales: trades?.filter((t) => t.sold && t.from === address) ?? [],
      funding: funds[i],
    }));
    return Response.json(
      { nodes, trades: trades?.length ?? null },
      { headers: { "Cache-Control": "public, s-maxage=300" } },
    );
  } catch {
    return Response.json(
      { error: "Could not load holder data. Try again later." },
      { status: 502 },
    );
  }
}
