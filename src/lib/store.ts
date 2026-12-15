// Tiny key-value store over Redis: Upstash REST (KV_REST_API_*) or a plain
// REDIS_URL connection, whichever the Vercel Storage integration provides.

import "server-only";
import { createClient } from "redis";

// Vercel may add a custom prefix (e.g. STORAGE_KV_REST_API_URL), so fall back
// to any variable ending in the standard name.
function env(...names: string[]): string {
  for (const n of names) if (process.env[n]) return process.env[n]!;
  for (const n of names) {
    const key = Object.keys(process.env).find((k) => k.endsWith(`_${n}`) && process.env[k]);
    if (key) return process.env[key]!;
  }
  return "";
}

const URL_ = env("KV_REST_API_URL", "UPSTASH_REDIS_REST_URL");
const TOKEN = env("KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN");
// Plain Redis connection string (e.g. Vercel's "Redis" integration sets only REDIS_URL).
const REDIS_URL = env("REDIS_URL", "KV_URL");

const useRest = Boolean(URL_ && TOKEN);
export const storeConfigured = () => useRest || Boolean(REDIS_URL);

type Client = ReturnType<typeof createClient>;
const g = globalThis as unknown as { __redis?: Promise<Client> };

function tcp(): Promise<Client> {
  if (!g.__redis) {
    const client = createClient({ url: REDIS_URL, socket: { connectTimeout: 10_000 } });
    client.on("error", () => {}); // errors surface on the command itself
    g.__redis = client.connect().catch((e) => {
      g.__redis = undefined;
      throw e;
    }) as Promise<Client>;
  }
  return g.__redis;
}

async function cmd<T = unknown>(...args: (string | number)[]): Promise<T> {
  if (!storeConfigured()) throw new Error("Storage is not configured (add Redis in Vercel).");
  if (!useRest) {
    const client = await tcp();
    return (await client.sendCommand(args.map(String))) as T;
  }
  const res = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(args.map(String)),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json()) as { result?: T; error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? `Storage error ${res.status}`);
  return body.result as T;
}

export async function getJson<T>(key: string): Promise<T | null> {
  const v = await cmd<string | null>("GET", key);
  return v ? (JSON.parse(v) as T) : null;
}
export async function setJson(key: string, value: unknown, ttlSec?: number) {
  if (ttlSec) await cmd("SET", key, JSON.stringify(value), "EX", ttlSec);
  else await cmd("SET", key, JSON.stringify(value));
}
export const del = (key: string) => cmd("DEL", key);
export const sadd = (key: string, member: string) => cmd("SADD", key, member);
export const srem = (key: string, member: string) => cmd("SREM", key, member);
export const smembers = (key: string) => cmd<string[]>("SMEMBERS", key);
export const scard = (key: string) => cmd<number>("SCARD", key);
/** Add to the front of a capped list (newest first). */
export async function pushCapped(key: string, value: unknown, max: number) {
  await cmd("LPUSH", key, JSON.stringify(value));
  await cmd("LTRIM", key, 0, max - 1);
}
export async function listJson<T>(key: string, n: number): Promise<T[]> {
  const rows = await cmd<string[]>("LRANGE", key, 0, n - 1);
  return (rows ?? []).map((r) => JSON.parse(r) as T);
}

export type Prefs = { cost?: number; liquidity?: number; creator?: number; drop: number; digest: boolean; digestHourUtc: number };
export const DEFAULT_PREFS: Prefs = { drop: 20, digest: true, digestHourUtc: 7 };
export const getPrefs = async (chat: string): Promise<Prefs> => ({ ...DEFAULT_PREFS, ...((await getJson<Partial<Prefs>>(`pref:${chat}`)) ?? {}) });
export const setPrefs = async (chat: string, p: Partial<Prefs>) => setJson(`pref:${chat}`, { ...(await getPrefs(chat)), ...p });

// ---- Data model ----
// sub:<chatId>            -> { wallets: string[] }          a Telegram chat and the wallets it watches
// subs                    -> set of chatIds                  everyone to check on each run
// link:<code>             -> { wallet }  (1 hour)            pending "connect Telegram" codes
// seen:<chatId>:<wallet>  -> { [mint]: SeenToken }           what we last told them, to alert only on news
// hold:<chatId>:<wallet>  -> Snapshot                        on-chain holdings at the last check (incoming alerts)
// tw:<chatId>             -> { mints: string[] }            tokens watched without holding them
// tseen:<chatId>          -> { [mint]: SeenToken }           last state of each watched token, for alerts
// pref:<chatId>           -> Prefs                           price-drop threshold and morning digest settings
// digest:<chatId>         -> "YYYY-MM-DD"                    day the last digest was sent
// runs                    -> list of RunLog (newest first)   public activity log, no wallets or chats
// events                  -> list of EventLog                public log of alerts sent (token + kind only)

export type Sub = { wallets: string[] };
export type TokenWatch = { mints: string[] };
export const MAX_TOKENS_WATCHED = 10;
export const getTokenWatch = async (chat: string): Promise<TokenWatch> => (await getJson<TokenWatch>(`tw:${chat}`)) ?? { mints: [] };
export type SeenToken = {
  signals: string[];
  liquidityUsd: number | null;
  holders: number | null;
  costAlert?: boolean;
  lastQuote?: number;
  priceRef?: number | null; // highest price since watching began or since the last drop alert
  valueUsd?: number; // position value at the last check (for the digest)
};
export type RunLog = { at: string; source: string; ms: number; wallets: number; tokens?: number; alerts: number; incoming: number; drops: number; errors: number; lastError?: string };
export type EventLog = { at: string; kind: "risk" | "drop" | "incoming" | "digest" | "scout"; token: string | null; detail: string };

// Keep public outcome data separate from per-chat watcher state. Each call
// has its own key so overlapping schedulers cannot overwrite unrelated calls.
export async function recordCall(c:import("./outcomes").Call){
 const key=`call:${c.kind}:${c.mint}:${Math.floor(c.at/3600000)}`
 if(await cmd("SET",key,JSON.stringify(c),"EX",30*86400,"NX"))await pushCapped("call-index",key,500)
}
export async function readCalls(){
 const keys=await listJson<string>("call-index",500)
 if(!keys.length)return []
 const rows=await cmd<(string|null)[]>("MGET",...keys)
 return rows.flatMap((r,i)=>r?[{key:keys[i],call:JSON.parse(r) as import("./outcomes").Call}]:[])
}

/** Set a key only if it does not exist yet (true when this call set it). Used for webhook de-duplication. */
export async function setOnce(key: string, ttlSec: number): Promise<boolean> {
  return Boolean(await cmd("SET", key, "1", "EX", ttlSec, "NX"));
}
