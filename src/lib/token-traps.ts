// On-chain checks, read straight from Solana: powers a token's creator can switch
// on with Token-2022 (take your tokens, tax every sale, block transfers, pause
// trading), whether YOUR tokens are frozen right now, and a simulated sale that
// tells you whether selling would actually work, without sending anything.

import "server-only";
import { rpc, TOKEN_2022, TOKEN_PROGRAM } from "./solana";
import type { Signal } from "./types";

const solscan = (a: string) => `https://solscan.io/account/${a}`;
// Regulated stablecoins use these powers for legal compliance (freezing stolen funds, court orders).
const REGULATED: Record<string, string> = {
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": "PayPal USD (issued by Paxos)",
  "2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH": "Global Dollar (issued by Paxos)",
};

type Ext = { extension: string; state?: Record<string, unknown> };
type FeeTier = { epoch: number; transferFeeBasisPoints: number; maximumFee: number };
type MintParsed = { owner: string; data: { parsed?: { info: { extensions?: Ext[] } } } } | null;

let epochCache: { at: number; epoch: number } | null = null;
async function currentEpoch() {
  if (epochCache && Date.now() - epochCache.at < 3600_000) return epochCache.epoch;
  const e = await rpc<{ epoch: number }>("getEpochInfo", []);
  epochCache = { at: Date.now(), epoch: e.epoch };
  return e.epoch;
}

/** Signals from a token's on-chain settings (Token-2022 extensions). */
export async function mintTraps(mint: string): Promise<{ program: "token" | "token-2022" | null; signals: Signal[] }> {
  const acc = (await rpc<{ value: MintParsed }>("getAccountInfo", [mint, { encoding: "jsonParsed" }])).value;
  if (!acc) return { program: null, signals: [] };
  const program = acc.owner === TOKEN_2022 ? "token-2022" : acc.owner === TOKEN_PROGRAM ? "token" : null;
  const exts = acc.data.parsed?.info.extensions ?? [];
  const get = (name: string) => exts.find((e) => e.extension === name);
  const signals: Signal[] = [];

  const delegate = get("permanentDelegate")?.state?.delegate as string | null | undefined;
  if (delegate && REGULATED[mint]) {
    signals.push({
      id: "permanent-delegate",
      severity: "low",
      title: "The issuer can move or burn tokens (compliance)",
      detail: `${REGULATED[mint]} is a regulated stablecoin; its issuer keeps this power to meet legal requirements. On any other token it would be a serious red flag.`,
      evidence: [{ label: "Delegate address", href: solscan(delegate) }],
    });
  } else if (delegate) {
    signals.push({
      id: "permanent-delegate",
      severity: "critical",
      title: "Someone can take tokens out of your wallet",
      detail: "This token has a \"permanent delegate\": one address can move or burn tokens from any holder's wallet, including yours, at any time and without asking.",
      evidence: [{ label: "Delegate address", href: solscan(delegate) }],
    });
  }

  if (get("nonTransferable")) {
    signals.push({ id: "non-transferable", severity: "critical", title: "This token can't be sent or sold", detail: "It's marked non-transferable on-chain, so it can never leave your wallet.", evidence: [] });
  }

  const pause = get("pausableConfig")?.state as { authority?: string | null; paused?: boolean } | undefined;
  if (pause?.paused) {
    signals.push({ id: "paused", severity: "critical", title: "Trading is paused", detail: "The issuer has switched on the pause: nobody can transfer or sell this token right now.", evidence: pause.authority ? [{ label: "Pause authority", href: solscan(pause.authority) }] : [] });
  } else if (pause?.authority) {
    signals.push({ id: "pausable", severity: "high", title: "The issuer can pause all trading", detail: "One switch held by the issuer stops every transfer and sale for all holders.", evidence: [{ label: "Pause authority", href: solscan(pause.authority) }] });
  }

  const hook = get("transferHook")?.state as { authority?: string | null; programId?: string | null } | undefined;
  if (hook?.programId) {
    signals.push({
      id: "transfer-hook",
      severity: "high",
      title: "A custom program runs on every transfer",
      detail: "Each transfer calls a program chosen by the issuer. It can refuse transfers, so it can stop you from selling.",
      evidence: [{ label: "Hook program", href: solscan(hook.programId) }],
    });
  } else if (hook?.authority && !REGULATED[mint]) {
    signals.push({ id: "transfer-hook-settable", severity: "medium", title: "The issuer can add a transfer blocker", detail: "No transfer program is set today, but the issuer can add one later that refuses transfers.", evidence: [{ label: "Hook authority", href: solscan(hook.authority) }] });
  }

  const fee = get("transferFeeConfig")?.state as { newerTransferFee?: FeeTier; olderTransferFee?: FeeTier; transferFeeConfigAuthority?: string | null } | undefined;
  if (fee?.newerTransferFee) {
    const epoch = await currentEpoch().catch(() => null);
    const newer = fee.newerTransferFee;
    const active = epoch !== null && epoch < newer.epoch && fee.olderTransferFee ? fee.olderTransferFee : newer;
    const now = active.transferFeeBasisPoints / 100;
    const upcoming = active !== newer && newer.transferFeeBasisPoints > active.transferFeeBasisPoints ? newer.transferFeeBasisPoints / 100 : null;
    const auth = fee.transferFeeConfigAuthority;
    if (now > 0 || upcoming) {
      signals.push({
        id: "transfer-fee",
        severity: now >= 10 || (upcoming ?? 0) >= 10 ? "high" : "medium",
        title: `Every transfer is taxed${now > 0 ? ` ${now}%` : ""}`,
        detail: `This token takes ${now}% of every transfer, including your sale${upcoming ? `, rising to ${upcoming}% from epoch ${newer.epoch}` : ""}.${auth ? " The issuer can change the rate." : ""}`,
        evidence: auth ? [{ label: "Fee authority", href: solscan(auth) }] : [],
      });
    } else if (auth && !REGULATED[mint]) {
      signals.push({ id: "transfer-fee-settable", severity: "medium", title: "A sell tax can be switched on", detail: "There's no transfer fee today, but the issuer can add one (up to 100%) that would apply to your sale.", evidence: [{ label: "Fee authority", href: solscan(auth) }] });
    }
  }

  const defaultState = get("defaultAccountState")?.state?.accountState;
  if (defaultState === "frozen") {
    signals.push({ id: "default-frozen", severity: "high", title: "New holders start frozen", detail: "Anyone who receives this token gets it frozen until the issuer unfreezes them, so new buyers may be unable to sell.", evidence: [] });
  }

  return { program, signals };
}

/** Mints whose token account in this wallet is frozen right now. */
export async function frozenMints(wallet: string): Promise<Set<string>> {
  type Acc = { account: { data: { parsed: { info: { mint: string; state: string } } } } };
  const lists = await Promise.all(
    [TOKEN_PROGRAM, TOKEN_2022].map((programId) => rpc<{ value: Acc[] }>("getTokenAccountsByOwner", [wallet, { programId }, { encoding: "jsonParsed" }])),
  );
  const out = new Set<string>();
  for (const l of lists) for (const a of l.value) if (a.account.data.parsed.info.state === "frozen") out.add(a.account.data.parsed.info.mint);
  return out;
}

export const frozenSignal: Signal = {
  id: "your-tokens-frozen",
  severity: "critical",
  title: "Your tokens are frozen right now",
  detail: "The issuer has frozen your token account. You can't sell or move these tokens until they unfreeze it.",
  evidence: [],
};

export type SellTest = { ok: boolean; reason: string | null; logs: string[] };

/** Run the signed-to-be sale on Solana as a test (nothing is sent) and report whether it would succeed. */
export async function simulateSale(base64Tx: string): Promise<SellTest> {
  const r = await rpc<{ value: { err: unknown; logs: string[] | null } }>("simulateTransaction", [
    base64Tx,
    { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" },
  ]);
  const logs = r.value.logs ?? [];
  if (!r.value.err) return { ok: true, reason: null, logs: [] };
  const text = logs.join("\n");
  const reason = /frozen/i.test(text)
    ? "Your token account is frozen."
    : /insufficient lamports|insufficient funds/i.test(text)
      ? "Not enough SOL in the wallet to pay the network fee."
      : /slippage|0x1771|exceeds desired/i.test(text)
        ? "The price moved past the allowed slippage during the test. Try again."
        : /transfer ?hook|hook/i.test(text)
          ? "The token's transfer program refused the transfer."
          : "The sale failed when tested on Solana.";
  return { ok: false, reason, logs: logs.slice(-6) };
}
