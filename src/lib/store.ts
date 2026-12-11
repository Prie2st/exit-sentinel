// Tiny key-value store over Upstash Redis's REST API (free tier; added from the
// Vercel dashboard under Storage). Works with either naming Vercel uses.

import "server-only";

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";

export const storeConfigured = () => Boolean(URL_ && TOKEN);

async function cmd<T = unknown>(...args: (string | number)[]): Promise<T> {
  if (!storeConfigured()) throw new Error("Storage is not configured (add Upstash Redis in Vercel).");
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

// ---- Data model ----
// sub:<chatId>            -> { wallets: string[] }          a Telegram chat and the wallets it watches
// subs                    -> set of chatIds                  everyone to check on each run
// link:<code>             -> { wallet }  (1 hour)            pending "connect Telegram" codes
// seen:<chatId>:<wallet>  -> { [mint]: SeenToken }           what we last told them, to alert only on news

export type Sub = { wallets: string[] };
export type SeenToken = { signals: string[]; liquidityUsd: number | null; holders: number | null };
