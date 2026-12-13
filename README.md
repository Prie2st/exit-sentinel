# Exit Sentinel

**Know when to get out.** Exit Sentinel checks every token in your Solana wallet for the signs that usually come before a loss: the creator selling, holders leaving, liquidity that can be pulled, a few wallets holding most of the supply. It explains each one in plain English with the evidence, messages you on Telegram when something new and serious happens, and lets you exit to USDC in one tap, showing exactly what the exit costs before you sign.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (AI Agents track: an autonomous watcher that monitors, decides and acts).

- **Live app:** https://exitsentinel.vercel.app
- **Demo video:** _add link_

<!-- Add 2–4 screenshots: wallet scan, an expanded high-risk token, the exit page, a Telegram alert. -->

## What it does

1. **Scan** any wallet (paste it or connect). Every token except SOL and stablecoins gets a level, *Get out / High risk / Watch / No red flags*, and the reasons behind it, each with links to the evidence (creator wallet, the actual sale transactions, the pool).
2. **Exit** a risky token to USDC. You choose 25%, 50% or all; Exit Sentinel gets a live Jupiter quote and shows what you'd receive, the minimum after slippage, and **how much the exit costs compared with CoinGecko's market price**. If selling everything at once is expensive, it says so and suggests selling in parts. You sign in your own wallet; nothing is ever held for you.
3. **Watch.** Connect the wallet to Telegram in one click. Every 10 minutes the watcher re-checks it and messages you only about what's **new**: a fresh high or critical signal, liquidity down 30%+ since the last check, or holders down 5%+. The first check records a baseline, so you're not flooded on day one. It also tells you when **anyone sends the wallet something**: SOL, tokens or NFTs, with the sender, the value and a link to the transaction. Your own swaps are ignored, and arrivals that look like scam airdrops (links in the name, dust from lookalike addresses, fake prices) come with a plain-English warning.
4. **Ask the bot.** [@ExitSentinelBot](https://t.me/ExitSentinelBot) works on its own too: paste any wallet address for the full report (every token, each warning with its evidence, buttons to watch it or sell a risky token), or paste a token address to check it before you buy.

Real examples from testing: a meme-coin trader's $1,818 bag of FIONA was flagged as too large for its liquidity; the live exit quote confirmed selling it all would cost 6.9–14% versus the market. On fresh pump.fun launches the scan caught creators selling ($999 within hours, with links to each sale) while the price fell 47% in an hour.

## The signals

| Signal | Rule | Data |
|---|---|---|
| Can't be sold | CoinGecko flags the token as a honeypot | token info |
| Issuer can freeze / print | Freeze or mint authority still active | token info |
| The creator is selling | The creator wallet sold ≥ $500 of the token in 3 days (critical if ≥ $1,000 in 24h) | token info (creator) + the creator's wallet trades |
| Creator holds a large share | ≥ 10% of supply (high at 25%) | token info |
| A few wallets control the supply | Top 10 holders, liquidity pools excluded, own ≥ 50% (high at 70%) | top holders |
| Holders are leaving | Holder count down ≥ 2% in 24h (high at 5%) | holder count history |
| Price falling fast | ≤ −15% in 1h, or ≤ −30% in 6h and still falling | main pool |
| Sellers outnumber buyers | ≥ 2× as many sellers as buyers in the last hour | main pool |
| Liquidity can be pulled | < 50% of the main pool's liquidity locked on a pool under 30 days old | pool data |
| Position too large to exit | Your holding is ≥ 2% of one side of all its pools (high at 10%) | pools + your balance |
| Liquidity pulled (watch mode) | Total liquidity down ≥ 30% since the last check | our own snapshots |

## How CoinGecko API is used

All risk data comes from CoinGecko's onchain API (network `solana`):

| What | Endpoint |
|---|---|
| What the wallet holds, valued in USD | `GET /onchain/wallets/{address}/balances` (Analyst) |
| Creator, creator's share, mint/freeze authority, honeypot flag | `GET /onchain/networks/solana/tokens/{address}/info` |
| Pools: liquidity, 1h/6h/24h price change, buyers vs sellers | `GET /onchain/networks/solana/tokens/{address}/pools` |
| Locked liquidity on the main pool | `GET /onchain/networks/solana/pools/{address}` |
| Concentration | `GET /onchain/networks/solana/tokens/{address}/top_holders` |
| Holders leaving | `GET /onchain/networks/solana/tokens/{address}/holders_chart` |
| Is the creator selling? | `GET /onchain/networks/solana/wallets/{creator}/trades?token=…` (Analyst) |

Requests are rate-limited, time out after 20s and retry dropped connections, so one slow call can't stall a scan. "Data by CoinGecko API" is shown on every page.

## How Solana is used

- **Wallets:** any Wallet Standard wallet (Phantom, Solflare, Backpack) connects to scan and to sign exits.
- **Exits:** Jupiter Swap API v2 builds a swap of the token into USDC for the connected wallet; the user signs; Jupiter lands it. The page shows Jupiter's quote next to CoinGecko's market value, so the exit cost is visible before signing.
- **Incoming transfers, read from the chain:** the watcher snapshots each watched wallet with Solana JSON-RPC (`getBalance`, `getTokenAccountsByOwner` for both the Token and Token-2022 programs) and diffs it with the last snapshot. For each new arrival it finds the transaction (`getSignaturesForAddress`, `getTransaction`), skips it if the wallet signed it (the user's own swap), names the sender (fee payer), and reads the token or NFT name from Metaplex metadata or Token-2022's built-in metadata.
- **Evidence:** every signal links to Solscan (creator wallet, sale transactions) or the pool on GeckoTerminal.

## Agent behaviour

The watcher runs on its own: an external scheduler (cron-job.org) calls `/api/cron` every 10 minutes with the `CRON_SECRET` header. A GitHub Actions schedule and a daily Vercel Cron call the same endpoint as backups (GitHub's free schedules can be delayed by hours, so they aren't relied on). For each watched wallet it scans, compares with what it last reported (stored in Redis: Upstash REST or any `REDIS_URL`), and sends only new findings, each grounded in the data above with links. Users talk to it in Telegram: paste a wallet for a full report with 🔔 Watch / Sell buttons, paste a token to check it before buying, or use `/status`, `/list`, `/stop`, `/help`.

## Run it yourself

```bash
git clone <this repo>
cd exit-sentinel
npm install
cp .env.example .env.local   # add COINGECKO_API_KEY; the Telegram/Redis values are only needed for alerts
npm run dev
```

### Turning on Telegram alerts

1. In Telegram, message **@BotFather**, send `/newbot`, and copy the token and username into `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_USERNAME`.
2. In Vercel → your project → **Storage**, add **Upstash Redis** (free). It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Set `APP_URL`, `TELEGRAM_WEBHOOK_SECRET` and `CRON_SECRET` (any long random strings for the two secrets) and redeploy.
4. Point the bot at the app once: `curl -H "Authorization: Bearer $CRON_SECRET" $APP_URL/api/telegram/setup`
5. Schedule the watcher: on cron-job.org (free), create a job that calls `$APP_URL/api/cron` every 10 minutes with the header `Authorization: Bearer $CRON_SECRET`. Optionally also add `APP_URL` and `CRON_SECRET` as GitHub Actions secrets so `.github/workflows/watch.yml` runs as a backup.

## Project layout

```
src/lib/coingecko.ts      CoinGecko client and typed endpoint helpers
src/lib/risk.ts           The risk engine: signals, severities, evidence
src/lib/jupiter.ts        Jupiter Swap API v2 (order + execute)
src/lib/alerts.ts         What's new since last time, alert and summary messages, the watch run
src/lib/store.ts          Upstash Redis (REST) for subscriptions and snapshots
src/lib/telegram.ts       Telegram Bot API
src/app/page.tsx          Scan a wallet
src/app/exit/             Exit a token to USDC
src/app/alerts/           Connect Telegram
src/app/api/*             scan, token, exit-quote, execute, alerts, telegram, cron
.github/workflows/watch.yml   Runs the watcher every 10 minutes
```

## Built during the hackathon

Everything in this repository was built from 1 December 2026 onwards. Signals point to risk; they can't predict the future, and nothing here is financial advice.
