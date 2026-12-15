// Routes the new Telegram screens: menu navigation, Radar, Exit intelligence, policies,
// Replay, performance, forensics and reports. Every callback is validated against this
// chat's own stored state (indices point into its own session, never another chat's).

import "server-only";
import {
  REPLAY_DEFAULT,
  SCENARIOS,
  adjustPolicy,
  askScreen,
  cachedInvestigation,
  exitPicks,
  exitQuoteScreen,
  exitQuotes,
  exitTokenScreen,
  exitWalletScreen,
  forensicsScreen,
  groupScreen,
  historyScreen,
  homeScreen,
  isAddress,
  performanceScreen,
  policyScreen,
  radarData,
  radarScreen,
  RADAR_FILTERS,
  replayMenu,
  replayScreen,
  replaySummary,
  savedPolicy,
  sendForensicsGraph,
  sendPerformanceChart,
  sendReplayChart,
  sendReport,
  statusScreen,
  type PolicyField,
  type RadarFilter,
} from "./bot-features";
import { CANCEL, HOME, getSession, setSession, show, type Screen } from "./bot-ui";
import { walletBalances } from "./coingecko";
import { presets, type Policy } from "./policy";
import { cachedScout, scoutMessage } from "./scout";
import { getJson, readCalls, sadd, setJson, setPrefs, smembers, srem } from "./store";
import { esc, send } from "./telegram";

const loading = (text: string): Screen => ({ html: `⏳ ${text}`, buttons: [[HOME]] });
const oops = (text: string): Screen => ({ html: `⚠️ ${text}`, buttons: [[HOME]] });
const expired = (): Screen => ({ html: "⌛ That menu has expired. Start again from Home.", buttons: [[HOME]] });

async function exitForWallet(chat: string, wallet: string, mid?: number) {
  await show(chat, loading("Reading the wallet's tokens…"), mid);
  const rows = await walletBalances(wallet).catch(() => null);
  if (!rows) return show(chat, oops("Couldn't read that wallet right now. Please try again."), mid);
  const picks = exitPicks(rows);
  await setSession(chat, { exitWallet: wallet, picks, wallet, awaiting: undefined });
  return show(chat, exitTokenScreen(wallet, picks), mid);
}

async function exitQuote(chat: string, mid: number | undefined, shares: number[]) {
  const s = await getSession(chat);
  if (!s.exit || !s.picks) return show(chat, expired(), mid);
  const pick = s.picks.find((p) => p.mint === s.exit!.mint);
  if (!pick) return show(chat, expired(), mid);
  await show(chat, loading(`Getting live Jupiter quotes for ${esc(pick.symbol)}…`), mid);
  const rows = await exitQuotes(pick, shares);
  return show(chat, exitQuoteScreen(s.exit.wallet, pick, rows, Date.now()), mid);
}

/** Handle a button from the new screens. Returns false when the data isn't ours. */
export async function routeCallback(chat: string, data: string, mid?: number): Promise<boolean> {
  const [ns, a = "", b = "", c = ""] = data.split(":");
  switch (ns) {
    case "nav": {
      if (a === "home" || a === "cancel") {
        await setSession(chat, { awaiting: undefined });
        await show(chat, homeScreen(), mid);
      } else if (a === "wallet" || a === "research" || a === "monitor") await show(chat, groupScreen(a), mid);
      else if (a === "exstart") return routeCallback(chat, "ex:start", mid);
      else await show(chat, homeScreen(), mid);
      return true;
    }
    case "rd": {
      const f = (a === "r" ? b : b) as RadarFilter;
      const filter: RadarFilter = f in RADAR_FILTERS ? f : "all";
      const page = a === "r" ? 0 : Math.max(0, Number(a) || 0);
      if (a === "r" || !(await getJson("radar:tg").catch(() => null))) await show(chat, loading("Scanning new Solana pools… (about 20 seconds)"), mid);
      const r = await radarData(a === "r").catch(() => null);
      await show(chat, r ? radarScreen(r.items, page, filter, r.at) : oops("Market data is unavailable right now. Try Refresh in a minute."), mid);
      return true;
    }
    case "ex": {
      const sub = await getJson<{ wallets: string[] }>(`sub:${chat}`);
      await setSession(chat, { awaiting: undefined });
      await show(chat, exitWalletScreen(sub?.wallets ?? []), mid);
      return true;
    }
    case "exw": {
      const sub = await getJson<{ wallets: string[] }>(`sub:${chat}`);
      const w = sub?.wallets[Number(a)];
      if (!w) await show(chat, expired(), mid);
      else await exitForWallet(chat, w, mid);
      return true;
    }
    case "exnew":
      await setSession(chat, { awaiting: "exit-wallet" });
      await show(chat, askScreen("Exit intelligence", "👛 Send the <b>public wallet address</b> to check. Never send a seed phrase or private key: Outpost will never ask for one.", "exstart"), mid);
      return true;
    case "ext": {
      const s = await getSession(chat);
      const p = s.picks?.[Number(a)];
      if (!p || !s.exitWallet) {
        await show(chat, expired(), mid);
        return true;
      }
      await setSession(chat, { exit: { wallet: s.exitWallet, mint: p.mint, symbol: p.symbol }, mint: p.mint });
      await exitQuote(chat, mid, [25, 50, 75, 100]);
      return true;
    }
    case "exq":
      await exitQuote(chat, mid, [25, 50, 75, 100]);
      return true;
    case "exc": {
      const s = await getSession(chat);
      if (!s.exit) await show(chat, expired(), mid);
      else {
        await setSession(chat, { awaiting: "exit-custom" });
        await show(chat, { html: `✏️ Send a percentage of your ${esc(s.exit.symbol)} to quote (1–100), e.g. <code>40</code>.`, buttons: [[CANCEL]] }, mid);
      }
      return true;
    }
    case "po": {
      const saved = await savedPolicy(chat);
      const s = await getSession(chat);
      let draft: Policy | null = a === "menu" && b === "discard" ? null : (s.policyDraft ?? null);
      if (a === "p" && b in presets) draft = { ...presets[b as keyof typeof presets] };
      if (a === "a" && ["drop", "liquidity", "creator", "cost"].includes(b) && (c === "0" || c === "1")) draft = adjustPolicy(draft ?? saved, b as PolicyField, Number(c) as 0 | 1);
      if (a === "save" && draft) {
        await setPrefs(chat, draft);
        await setSession(chat, { policyDraft: undefined });
        await show(chat, { ...policyScreen({ ...draft, custom: true }, null), html: "✅ <b>Policy saved.</b> The watcher uses it from the next run.\n\n" + policyScreen({ ...draft, custom: true }, null).html }, mid);
        return true;
      }
      if (a === "reset") draft = { ...presets.balanced };
      if (a === "off") {
        await setPrefs(chat, { liquidity: undefined, creator: undefined, cost: undefined });
        await setSession(chat, { policyDraft: undefined });
        await show(chat, policyScreen({ ...(await savedPolicy(chat)) }, null), mid);
        return true;
      }
      await setSession(chat, { policyDraft: draft ?? undefined });
      await show(chat, policyScreen(saved, draft), mid);
      return true;
    }
    case "rp": {
      const s = await getSession(chat);
      let st = s.replay ?? { ...REPLAY_DEFAULT };
      if (a === "menu") {
        await show(chat, replayMenu(), mid);
        return true;
      }
      if (a === "s" && SCENARIOS[Number(b)]) st = { ...REPLAY_DEFAULT, i: Number(b) };
      if (a === "t" && [10, 20, 30, 40].includes(Number(b))) st = { ...st, threshold: Number(b) };
      if (a === "k" && [100, 1000, 10000].includes(Number(b))) st = { ...st, stake: Number(b) };
      if (a === "c" && [1, 3, 5].includes(Number(b))) st = { ...st, cost: Number(b) };
      if (a === "d") {
        const r = replaySummary(st);
        const n = r.frames.length - 1;
        const cur = st.day ?? n;
        st = { ...st, day: b === "start" ? 0 : b === "end" ? null : b === "warn" ? Math.max(0, r.first) : Math.min(n, Math.max(0, cur + (Number(b) || 0))) };
      }
      await setSession(chat, { replay: st });
      if (a === "img") await sendReplayChart(chat, st);
      else await show(chat, replayScreen(st), a === "img" ? undefined : mid);
      return true;
    }
    case "pf": {
      if (a === "img") {
        await sendPerformanceChart(chat, [1, 7, 30].includes(Number(b)) ? Number(b) : 7);
        return true;
      }
      const days = [1, 7, 30].includes(Number(a)) ? Number(a) : 7;
      const calls = (await readCalls().catch(() => null))?.map((x) => x.call);
      await show(chat, calls ? performanceScreen(calls, days) : oops("The measurement archive is unavailable right now."), mid);
      return true;
    }
    case "fo": {
      if (a === "ask") {
        await setSession(chat, { awaiting: "forensics" });
        await show(chat, askScreen("Research › Wallet forensics", "🕸 Send a <b>token address</b>. I'll look at its creator and largest holders: who funded them, and who sold together.", "research"), mid);
        return true;
      }
      const mint = a === "img" ? b : a;
      if (!isAddress(mint)) return false;
      if (a === "img") await sendForensicsGraph(chat, mint);
      else await forensics(chat, mint, mid);
      return true;
    }
    case "rep": {
      if (a === "ask") {
        await setSession(chat, { awaiting: "report" });
        await show(chat, askScreen("Research › Report", "🖼 Send a <b>token address</b> for a shareable image report.", "research"), mid);
        return true;
      }
      if (!isAddress(a)) return false;
      await setSession(chat, { mint: a });
      await sendReport(chat, a);
      return true;
    }
    case "mute": {
      if (!isAddress(a)) return false;
      await setJson(`mute:${chat}:${a}`, Date.now(), 24 * 3600);
      await send(chat, "🔕 Muted for 24 hours. I'll keep tracking it quietly and alert you again after that. Change thresholds any time in /policy.");
      return true;
    }
    case "mon":
      await show(chat, await statusScreen(chat), mid);
      return true;
    case "hist":
      await show(chat, await historyScreen(chat), mid);
      return true;
    case "sc": {
      if (a === "sub") {
        const on = (await smembers("scout:subs").catch(() => [] as string[])).includes(chat);
        if (on) await srem("scout:subs", chat);
        else await sadd("scout:subs", chat);
        await send(chat, on ? "🔭 Daily new-pool brief turned off." : "🔭 Daily new-pool brief on: every morning at 08:00 UTC, the new Solana pools that pass Outpost's checks, and why the rest were dropped.");
        return true;
      }
      await show(chat, loading("Screening Solana pools opened in the last 24h…"), mid);
      await show(chat, { html: scoutMessage(await cachedScout(), esc), buttons: [[{ text: "🔭 Get it daily", callback_data: "sc:sub" }, HOME]] }, mid);
      return true;
    }
    case "dd":
      await setSession(chat, { awaiting: "dd" });
      await show(chat, askScreen("Research › Due diligence", "📝 Send a <b>token address</b> for a due-diligence memo: price history, liquidity, holders, security and same-category peers, every figure linked to its source.", "research"), mid);
      return true;
    case "ask": {
      const s = await getSession(chat);
      await setSession(chat, { awaiting: "ask" });
      await show(chat, { html: s.mint ? "🤖 Ask me anything about the last token you checked, e.g. <i>who is selling?</i>" : "🤖 Paste a token address first, then ask your question.", buttons: [[CANCEL]] }, mid);
      return true;
    }
  }
  return false;
}

export async function forensics(chat: string, mint: string, mid?: number) {
  await setSession(chat, { mint, awaiting: undefined });
  await show(chat, loading("Investigating the creator and largest holders… (up to 30 seconds)"), mid);
  const inv = await cachedInvestigation(mint).catch(() => null);
  return show(chat, inv && inv.nodes.length ? forensicsScreen(mint, inv) : oops("Couldn't load holder data for this token right now. Try again later."), mid);
}

export { exitForWallet, exitQuote };
