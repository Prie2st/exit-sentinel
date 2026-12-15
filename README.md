# Outpost

**Know when to get out.** Outpost checks every token in your Solana wallet for the signs that usually come before a loss: the creator selling, holders leaving, liquidity that can be pulled, a few wallets holding most of the supply. It explains each one in plain English with the evidence, reads the token's own settings on Solana for traps (someone can take your tokens, a sell tax, a transfer blocker), messages you on Telegram when something new and serious happens and explains why, and lets you exit to USDC in one tap: tested on Solana first, with exactly what the exit costs before you sign.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (AI Agents track: an autonomous watcher that monitors, decides and acts).

- **Live app:** https://getoutpost.vercel.app
- **Demo video:** https://youtu.be/mPJyXV8r4R8

### Try the intelligence tools

- [Replay](https://getoutpost.vercel.app/replay) plays archived FIONA and BONK daily closes and volume from CoinGecko via `/api/profile`. The simulation observes a trailing drop and models an exit at the next close less a chosen cost. It cannot establish historical execution quality.
- **Exit intelligence** in a wallet scan compares live, independent Jupiter quotes with CoinGecko market values. Check different sizes to see the largest tested share within your limit. Totals exclude skipped positions and missing prices.
- [Performance](https://getoutpost.vercel.app/performance) measures newly delivered alerts. The existing cron job samples CoinGecko at 1h, 6h and 24h with a 30-minute grace period. Scores use the first delivery per mint, trigger group and UTC hour. Redis stores up to 500 recent public records including the mint and decision, without user addresses, position sizes or chat IDs. A 10% decline at the 24h check counts as a hit. Missing observations stay unscored.
- [Radar](https://getoutpost.vercel.app/radar) pairs the hourly scout with a five-minute feed of new pools. Reserve, holder and recovery signals require repeat observations in Redis. Pool samples come from page visits.
- **Wallet forensics** on a token profile compares the creator and up to five top holders. It checks recent direct SOL transfers and sales within five minutes in the main pool. A shared sender could be an exchange. These links cannot prove common ownership.
- **Share a token check** as a PNG, print to PDF or copy the live link. The QR code opens the latest token profile, which can change after export.
- [Policies](https://getoutpost.vercel.app/alerts) let a chat set price, liquidity, creator sales and position exit-cost thresholds. Send `/policy` or “Alert me if price drops 15% or exit costs over 4%” in Telegram. Review the proposed values before confirming. Cost checks rotate through one holding per wallet per run as time permits. The existing setup endpoint refreshes the bot command menu.

### Screenshots

**Wallet scan:** every token you hold, each flag with its evidence.

![Wallet scan](public/screenshots/wallet.jpg)

**Check a token before you buy:** history, peak and fall, who holds it, who already made money, and a suggested maximum position.

![Token check](public/screenshots/token.jpg)

**Exit to USDC:** live Jupiter quote against the market price, with a Solana sale simulation before you sign.

![Exit to USDC](public/screenshots/exit.jpg)

**Watcher activity:** a public log of every scheduled check and every message sent.

![Watcher activity](public/screenshots/activity.jpg)

## What it does

1. **Scan** any wallet (paste it or connect). Every token except SOL and stablecoins gets a level, *Get out / High risk / Watch / No red flags*, and the reasons behind it, each with links to the evidence (creator wallet, the actual sale transactions, the pool).
2. **Exit** a risky token to USDC. You choose 25%, 50% or all; Outpost gets a live Jupiter quote and shows what you'd receive, the minimum after slippage, and **how much the exit costs compared with CoinGecko's market price**. If selling everything at once is expensive, it says so and suggests selling in parts. You sign in your own wallet; nothing is ever held for you.
3. **Watch.** Connect the wallet to Telegram in one click. Every 10 minutes the watcher re-checks it and messages you only about what's **new**: a fresh high or critical signal, liquidity down 30%+ since the last check, or holders down 5%+. The first check records a baseline, so you're not flooded on day one. It also tells you when **anyone sends the wallet something**: SOL, tokens or NFTs, with the sender, the value and a link to the transaction. Your own swaps are ignored, and arrivals that look like scam airdrops (links in the name, dust from lookalike addresses, fake prices) come with a plain-English warning.
4. **Check before you buy.** [`/token`](https://getoutpost.vercel.app/token) (or paste a token into the bot) gives a token's whole story from CoinGecko: when it first traded and when it left its launchpad, its peak and how far it has fallen, its worst day, a price chart since launch, market cap and volume, how the supply is spread across holders and whether holders are leaving, the wallets that already took the most profit (flagging the creator), its GeckoTerminal score, categories and links, plus every risk check above. The top of the page sums it up in plain English: "It's 95% below its peak of $0.00499 on 24 Nov 2026." It also shows how far it has **already run since its first trade** ("6.6×"), and a **suggested max position**: the largest sale that costs no more than 2% beyond normal pool fees, measured with live Jupiter sell quotes at $100, $1k, $5k and $25k (FIONA: about $400; BONK: at least $25,000).
5. **Watch any token, even one you don't hold.** Paste a token into the bot and tap **👁 Watch this token** (or **👁 Watch on Telegram** on its `/token` page). It gets the same alerts as your wallet: new risks, the creator selling, liquidity pulled, holders leaving, new on-chain traps and price drops. `/tokens` lists everything you watch; tap one for its full report.
6. **Know why.** Every alert says what actually happened, from the trades on the token's main pool: how much was sold and bought in the last 2 hours, and who the biggest sellers were, named when it's **the creator** or **a top holder**, each linked to the transaction. It also compares the move with SOL and the whole crypto market over 24 hours, so you know whether it's this token or the market ("SOL −4.1%, all crypto −4.2%. This token −99.8%: the move is this token's own").
7. **Exit from anywhere.** Every exit is also a **Solana Action (Blink)**: any token's exit link (`/exit?mint=…`, copyable from the exit page) unfurls as a card with the token's current risk and Sell 25% / 50% / All buttons that work in any Blink-aware wallet or site.
8. **Clean up.** `/cleanup` finds token **approvals** (another address allowed to spend your tokens, a common way wallets are drained) and **empty token accounts** (each locks about 0.002 SOL). One transaction, tested on Solana first and signed in your wallet, revokes the approvals and closes the accounts, sending the SOL back to you.
9. **Price drops and a morning digest.** Get an alert when a token falls 20% (or your own `/drop` level) from its high since you started watching, and a short morning summary of every watched wallet (`/digest`).
10. **See it working.** [`/activity`](https://getoutpost.vercel.app/activity) is the watcher's public log: every run, what triggered it, how many wallets it checked and what it sent. No wallets or chats are shown.
11. **The agent's call.** Every token gets a decision, not just data: **🔴 Get out now**, **🟠 Watch closely** or **🟢 No action needed**, with a one-sentence reason. Gemini weighs all the evidence above and explains it; guard rails keep it within one step of fixed rules, never below "watch" when a warning applies, and a token that can't be sold is always "get out now". Without Gemini (no key, quota, timeout) the rules decide. It appears on alerts, on Telegram reports and on the `/token` page.
12. **Ask Outpost.** After a token report in Telegram, tap 🤖 **Ask Outpost about it** or just type a question ("is it safe to put $200 in?", "who is selling?"). The answer uses only the live facts Outpost measured.
13. **Due-diligence memo.** On `/token` (**Write the memo**), in Telegram (📝 button or `/memo`) or over MCP: price history, liquidity and exit size, holder concentration, security flags and **same-category peers** (the coins in its CoinGecko category closest in market cap). Every figure is a numbered fact with a link to the data behind it (CoinGecko, GeckoTerminal, Solscan, Jupiter), and the memo cites them as [1], [2]… Gemini writes it; a template writes it from the same facts when Gemini isn't available.
14. **Why did it move?** Alerts and reports add how the token's **CoinGecko category** moved over 24h ("Pump.fun Ecosystem −3.2%" while the token fell 16.7%: it's the token, not its sector) and any **new pool** opened for it in the last 24h with real liquidity.
15. **New-pool scout.** `/scout` in Telegram (or `/scout on` for a brief every morning at 08:00 UTC) screens Solana pools opened in the last 24h with CoinGecko's megafilter, then drops tokens with a live mint or freeze authority, honeypots, thin liquidity, little trading, no successful sells, fewer than 100 holders or a top 10 holding over 50%, and lists what passed with its reasons and what was dropped and why.
16. **Price check for agent trades.** Other bots and AI agents can ask Outpost before they swap: `GET /api/price-check?input=SOL&output=USDC&amount=1` compares a live Jupiter quote with CoinGecko's market price and answers **allow / warn / block** (defaults: warn above 1% worse than market, block above 3%), with the reason and sources. Example: selling a $1,500 FIONA bag in one go → **block** (6.1% worse than market); 1 SOL → USDC → **allow** (0.06%).
17. **MCP server for AI agents.** `https://getoutpost.vercel.app/api/mcp` is a remote MCP server (Streamable HTTP, read-only, no key needed) with four tools: `price_check`, `token_risk` (warnings + the agent's call), `token_memo` and `new_pool_scout`. Any MCP client, or a Solana Agent Kit agent, can add it by URL.
18. **Ask the bot.** [Outpost on Telegram](https://t.me/GetOutpostBot) works on its own too: paste any wallet address for the full report (every token, each warning with its evidence, buttons to watch it or sell a risky token), or paste a token address to check it before you buy.

Real examples from testing: a meme-coin trader's $1,818 bag of FIONA was flagged as too large for its liquidity; the live exit quote confirmed selling it all would cost 6.9–14% versus the market. On fresh pump.fun launches the scan caught creators selling ($999 within hours, with links to each sale) while the price fell 47% in an hour.

## The signals

| Signal | Rule | Data |
|---|---|---|
| Can't be sold | CoinGecko flags the token as a honeypot | token info |
| Issuer can freeze / print | Freeze or mint authority still active | token info |
| The creator is selling | The creator wallet sold ≥ $500 of the token in 3 days (critical if ≥ $1,000 in 24h) | token info (creator) + the creator's wallet trades |
| Creator holds a large share | ≥ 10% of supply (high at 25%), **read from Solana** (CoinGecko's figure can lag on new tokens; it falls back to CoinGecko if the read fails) | token info (creator) + Solana: `getTokenAccountsByOwner` + `getTokenSupply` |
| A few wallets control the supply | Top 10 holders, liquidity pools excluded, own ≥ 50% (high at 70%) | top holders |
| Holders are leaving | Holder count down ≥ 2% in 24h (high at 5%) | holder count history |
| Price falling fast | ≤ −15% in 1h, or ≤ −30% in 6h and still falling | main pool |
| Sellers outnumber buyers | ≥ 2× as many sellers as buyers in the last hour | main pool |
| Liquidity can be pulled | < 50% of the main pool's liquidity locked on a pool under 30 days old | pool data |
| Position too large to exit | Your holding is ≥ 2% of one side of all its pools (high at 10%) | pools + your balance |
| Liquidity pulled (watch mode) | Total liquidity down ≥ 30% since the last check | our own snapshots |
| Price drop (watch mode) | Price down ≥ the chat's `/drop` level (default 20%) from its high since watching began | wallet balances |
| **Someone can take your tokens** | Token-2022 *permanent delegate* set (context added for regulated stablecoins and tokenized stocks) | Solana: mint account |
| **Every transfer is taxed** | Token-2022 transfer fee > 0, or a rise already scheduled; *settable* if an authority can switch one on | Solana: mint account |
| **Transfers can be blocked** | Token-2022 transfer hook program set (or settable) | Solana: mint account |
| **Trading can be paused** | Token-2022 pausable config (critical if paused now) | Solana: mint account |
| New holders start frozen / can't transfer | Default account state *frozen*; non-transferable | Solana: mint account |
| **Your tokens are frozen** | The wallet's own token account is frozen right now | Solana: token accounts |
| **Can I actually sell?** | The exact Jupiter sale is run as a simulation on Solana before you sign | Solana: `simulateTransaction` |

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
| "What happened": who sold, how much | `GET /onchain/networks/solana/pools/{address}/trades` |
| Check before you buy: price, market cap, FDV, 24h volume, launchpad status | `GET /onchain/networks/solana/tokens/{address}` |
| Check before you buy: price history since launch (peak, worst day, chart) | `GET /onchain/networks/solana/tokens/{address}/ohlcv/day` |
| Check before you buy: who already made money | `GET /onchain/networks/solana/tokens/{address}/top_traders` |
| Check before you buy: all-time high/low, rank, categories (listed coins) | `GET /coins/{id}` |
| Check before you buy: description, socials, GeckoTerminal score, holder distribution | `GET /onchain/networks/solana/tokens/{address}/info` |
| What happened: is it the token or the market? (cached 10 min) | `GET /simple/price?ids=solana&include_24hr_change=true`, `GET /global` |
| Value of tokens that arrive in a wallet; price check (on-chain price) | `GET /onchain/simple/networks/solana/token_price/{addresses}` |
| Price check: aggregated price when a token has no on-chain price (e.g. USDC) | `GET /simple/token_price/solana?contract_addresses=…` |
| Why it moved: the token's category and how it moved in 24h | `GET /coins/{id}` (categories) + `GET /coins/categories` (cached 30 min) |
| Why it moved: pools opened in the last 24h | `GET /onchain/networks/solana/tokens/{address}/pools` |
| Memo: same-category peers closest in market cap | `GET /coins/markets?category=…&price_change_percentage=24h,7d` |
| New-pool scout: Solana pools opened in the last 24h, by volume | `GET /onchain/pools/megafilter?networks=solana&pool_created_hour_max=24&reserve_in_usd_min=…&include=base_token` |
| New-pool scout: mint/freeze authority, honeypot, holders, top 10 | `GET /onchain/networks/solana/tokens/{address}/info` |

Requests are rate-limited, time out after 20s and retry dropped connections, so one slow call can't stall a scan. "Data by CoinGecko API" is shown on every page.

## How Solana is used

- **Wallets:** any Wallet Standard wallet (Phantom, Solflare, Backpack) connects to scan and to sign exits.
- **Exits:** Jupiter Swap API v2 builds a swap of the token into USDC for the connected wallet; the user signs; Jupiter lands it. The page shows Jupiter's quote next to CoinGecko's market value, so the exit cost is visible before signing.
- **Incoming transfers, read from the chain:** the watcher snapshots each watched wallet with Solana JSON-RPC (`getBalance`, `getTokenAccountsByOwner` for both the Token and Token-2022 programs) and diffs it with the last snapshot. For each new arrival it finds the transaction (`getSignaturesForAddress`, `getTransaction`), skips it if the wallet signed it (the user's own swap), names the sender (fee payer), and reads the token or NFT name from Metaplex metadata or Token-2022's built-in metadata.
- **Token traps, read from the chain:** each token's mint account is read with `getAccountInfo` (jsonParsed) to find Token-2022 extensions that put holders at risk: permanent delegate, transfer fee (current and scheduled, using `getEpochInfo`), transfer hook, pausable, default-frozen, non-transferable. The wallet's own token accounts are checked for a *frozen* state.
- **Sell test:** before you sign an exit, the exact Jupiter transaction is run with `simulateTransaction` (`sigVerify: false`, `replaceRecentBlockhash: true`). The exit page says whether the sale works, or why it would fail, without sending anything.
- **Solana Actions / Blinks:** `GET /api/actions/exit?mint=…` returns an Action card (risk summary + Sell 25/50/100% buttons) and `POST` returns a ready-to-sign sale for the connecting wallet. `/actions.json` maps the site's `/exit` links to it, with the CORS and `X-Action-Version` / `X-Blockchain-Ids` headers the spec requires.
- **Wallet cleanup transactions:** approvals and empty accounts are found with `getTokenAccountsByOwner` across both token programs. The app builds one transaction of SPL Token `Revoke` and `CloseAccount` instructions (rent goes back to the owner), simulates it, the user signs it in their wallet, and it's sent with `sendTransaction` and confirmed with `getSignatureStatuses`.
- **Creator's real balance:** the creator's share of supply is read on-chain (`getTokenAccountsByOwner` filtered by mint, plus `getTokenSupply`). In testing on fresh launches, CoinGecko showed 2.88% for a creator who had already sold everything, so the chain wins.
- **Max position from real liquidity:** Jupiter sell quotes (no wallet needed) at increasing sizes find where the exit cost rises 2% above the smallest sale's.
- **Evidence:** every signal links to Solscan (creator wallet, sale transactions) or the pool on GeckoTerminal.

## Outpost in Telegram

[@GetOutpostBot](https://t.me/GetOutpostBot) covers nearly everything the website does; only signing a transaction sends you to the site. `/menu` opens a grouped home screen (Wallet tools · Research · Monitoring · Agent performance · Replay · Market Radar), and menus edit in place with Back / Home / Cancel instead of flooding the chat. Paste any token or wallet address at any time.

| Command | What it does |
|---|---|
| `/radar` | **Market Radar**: new Solana pools with liquidity, age, volume, 1h/24h moves, buyers vs sellers and creator sales. Measured numbers and Outpost's inferred labels are shown separately. Filters (no flags / flagged / under 6h), pages, refresh, and per-pool buttons to check, watch, report or investigate. Daily brief via `/scout on`. |
| `/exit` | **Exit intelligence**: pick a watched wallet (or paste any public address), pick a token, and compare live Jupiter quotes for selling 25 / 50 / 75 / 100% (or a custom %) against CoinGecko's market value. Flags when selling everything costs 3%+, says when routes are unavailable, and links to the website to sign. Never asks for keys; never executes. |
| `/policy` | **Protection policy**: Conservative / Balanced / Aggressive presets, +/− buttons for price drop, liquidity withdrawn, creator sales and exit cost, Save / Discard / Reset / Off. Or type it: *"Alert me if liquidity drops by 20%, the creator sells more than $5,000, or my exit cost exceeds 4%"* (a strict grammar; nothing is saved until you confirm). The watcher evaluates the saved policy every run. |
| `/replay` | **Outpost Replay**: real price history, your warning threshold, starting position and cost; step through the timeline, jump to the warning, compare a hypothetical exit with holding (difference, drawdown), and get a branded chart image. Clearly labelled hypothetical. |
| `/performance` | **Agent performance**: Outpost's warnings vs the price-drop baseline, hits at 24h (a 10%+ fall), 1/6/24h samples and pending counts, latest alerts, 24h / 7 / 30-day filters, a chart image, and how it's measured. Insufficient data is shown as such. |
| `/forensics <token>` | **Wallet forensics**: creator and largest holders, their recent funding and sales, observed links (direct transfers, shared funders, sales within 5 minutes) with Solscan links, and a relationship graph image. Correlation is never presented as proof of common ownership. |
| `/report <token>` | **Shareable PNG report**: logo, call, reason, price, liquidity, concentration, distance from peak, holders, creator sales, warnings, timestamp and a QR code to the live report. Also at `/api/report-card?mint=…`. Contains public token data only. |
| `/memo`, `/ask`, `/scout` | Due-diligence memo, questions about the last token, new-pool scout (as before). |

Alerts now end with buttons: Check token · Exit options · Forensics · Report · Mute 24h · Policy, and each one is saved to the chat's **Alert history** (Monitoring menu). Sessions (last token, wallet, pending prompt) live in Redis for 24 hours; duplicate webhook deliveries are dropped by update id. Images are rendered on the server with Next's ImageResponse in Roboto and Azeret Mono.

## Agent behaviour

The watcher runs on its own: an external scheduler (cron-job.org) calls `/api/cron` every 10 minutes with the `CRON_SECRET` header. A GitHub Actions schedule and a daily Vercel Cron call the same endpoint as backups (GitHub's free schedules can be delayed by hours, so they aren't relied on). For each watched wallet it scans, compares with what it last reported (stored in Redis: Upstash REST or any `REDIS_URL`), and sends only new findings, each grounded in the data above with links. Users talk to it in Telegram: paste a wallet for a full report with 🔔 Watch / Sell buttons, paste a token to check it before buying, or use `/status`, `/list`, `/tokens`, `/memo`, `/ask`, `/scout`, `/drop`, `/digest`, `/stop`, `/help`. For each token it makes a call (get out / watch / no action) with Gemini inside fixed guard rails, and it answers questions from the same measured facts. When an alert fires, the agent pulls the pool's recent trades and explains who sold before sending it. Every run is appended to a public log (`/activity`) so anyone can check that it really runs on its own.

## Tests

`npm test` runs 95 tests (Node's test runner via `tsx`) on the logic that decides what users see: when an alert fires and when it stays quiet (new signals only, liquidity −30%, holders −5%, price drops and their reset), the agent's fallback call (get out / watch / no action), the price check's allow / warn / block rule, which new pools the scout drops and why, memo citations linking to their sources, every Telegram screen staying within Telegram's limits (text, callback data, buttons that do something), Radar pages and filters, the exit comparison, the policy editor and natural-language rules, Replay controls, performance and empty states, forensics wording, alert actions, PNG rendering and webhook authentication, scam-airdrop warnings, the "already ran" and max-position maths, the market-vs-token verdict, and message safety (token names are HTML-escaped, each evidence link appears once, wallet reports stay under Telegram's 4,096-character limit, button data under 64 bytes). They run on every push in GitHub Actions (`.github/workflows/test.yml`), together with a TypeScript check.

## Run it yourself

```bash
git clone https://github.com/Prie2st/outpost.git
cd outpost
npm install
cp .env.example .env.local   # add COINGECKO_API_KEY; GEMINI_API_KEY (free) is optional; Telegram/Redis only for alerts
npm run dev
```

### Turning on Telegram alerts

1. In Telegram, message **@BotFather**, send `/newbot`, and copy the token and username into `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_USERNAME`. Set `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` to the same username for the website links. Use [the Outpost avatar](public/brand/telegram-avatar.png) as the bot’s profile photo.
2. In Vercel → your project → **Storage**, add **Upstash Redis** (free). It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Set `APP_URL`, `TELEGRAM_WEBHOOK_SECRET` and `CRON_SECRET` (any long random strings for the two secrets) and redeploy.
4. Point the bot at the app once: `curl -H "Authorization: Bearer $CRON_SECRET" $APP_URL/api/telegram/setup`
5. Schedule the watcher: on cron-job.org (free), create a job that calls `$APP_URL/api/cron` every 10 minutes with the header `Authorization: Bearer $CRON_SECRET`. For the backup workflow, set the GitHub Actions secret `CRON_SECRET`. Forks also need the `APP_URL` secret.

On Vercel, production links use `VERCEL_PROJECT_PRODUCTION_URL` when available. Other deployments use `APP_URL`. When changing domains, update the production domain, `APP_URL`, and the backup workflow URL, redeploy, repeat step 4 to register the new Telegram webhook, and update the scheduled URL on cron-job.org.

## Project layout

```
src/lib/coingecko.ts      CoinGecko client and typed endpoint helpers
src/lib/risk.ts           The risk engine: signals, severities, evidence
src/lib/token-traps.ts    On-chain checks: Token-2022 traps, frozen accounts, sale simulation
src/lib/token-profile.ts  Check before you buy: a token's history and market from CoinGecko
src/lib/sizing.ts         'Already ran' and max-position maths (pure, tested)
src/lib/explain.ts        "What happened": who sold, from the pool's trades
src/lib/incoming.ts       Arrivals of SOL, tokens and NFTs, with scam warnings
src/lib/cleanup.ts        Approvals and empty accounts; builds the revoke/close transaction
src/lib/solana.ts         Solana JSON-RPC helpers and token/NFT metadata
src/lib/jupiter.ts        Jupiter Swap API v2 (order + execute)
src/lib/alerts.ts         The watch run: what's new, price drops, digest, run log
src/lib/bot-messages.ts   Telegram reports for wallets and tokens
src/lib/store.ts          Redis (Upstash REST or REDIS_URL): subscriptions, snapshots, logs
src/lib/telegram.ts       Telegram Bot API
src/app/page.tsx          Scan a wallet
src/app/exit/             Exit a token to USDC (with the sell test)
src/app/token/            Check a token before you buy
tests/                    npm test: alerts, warnings, sizing, market context, message safety
src/app/cleanup/          Revoke approvals, close empty accounts
src/app/activity/         The watcher's public log
src/app/alerts/           Connect Telegram
src/app/actions.json/     Blink rules for Solana Actions
src/app/api/*             scan, token, profile, exit-quote, execute, cleanup, actions/exit, alerts, telegram, cron
.github/workflows/watch.yml   Runs the watcher every 10 minutes
```

## Built during the hackathon

Everything in this repository was built from 1 December 2026 onwards. Signals point to risk; they can't predict the future, and nothing here is financial advice.
