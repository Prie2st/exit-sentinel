// Telegram messages: safe, within Telegram's limits, and honest about what they show.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tokenReport, walletReport } from "../src/lib/bot-messages";
import type { WalletScan } from "../src/lib/types";
import { signal, token } from "./helpers";

const WALLET = "DuEVXPCXvxKb66UMzqgNom4hxxXgU38SSzvrHgTEFvVn";
const scanOf = (n: number): WalletScan => ({
  wallet: WALLET,
  scannedAt: new Date().toISOString(),
  totalValueUsd: n * 100,
  atRiskValueUsd: 100,
  skipped: [],
  tokens: Array.from({ length: n }, (_, i) =>
    token({
      mint: `Mint${String(i).padStart(40, "1")}`,
      symbol: `T${i}`,
      signals: [signal("creator-selling", "critical", { detail: "x".repeat(300) }), signal("concentration", "high", { detail: "y".repeat(300) })],
    }),
  ),
});

describe("walletReport", () => {
  it("stays under Telegram's 4,096-character limit even for a big wallet", () => {
    const { html } = walletReport(scanOf(15), "https://exitsentinel.vercel.app", false);
    assert.ok(html.length < 4096, `length ${html.length}`);
    assert.match(html, /more in the full report/);
  });

  it("keeps every button's callback data within Telegram's 64-byte limit", () => {
    const { buttons } = walletReport(scanOf(3), "https://exitsentinel.vercel.app", false, { approvals: 2, empty: 5, reclaimLamports: 10_000_000 });
    for (const b of buttons.flat()) if (b.callback_data) assert.ok(Buffer.byteLength(b.callback_data) <= 64, b.callback_data);
    assert.ok(buttons.flat().some((b) => b.text.includes("Clean up")));
  });

  it("offers Watch or Stop watching depending on state", () => {
    assert.equal(walletReport(scanOf(1), "", false).buttons[0][0].callback_data, `w:${WALLET}`);
    assert.equal(walletReport(scanOf(1), "", true).buttons[0][0].callback_data, `u:${WALLET}`);
  });
});

describe("tokenReport", () => {
  it("escapes HTML in token names (names are chosen by whoever made the token)", () => {
    const { html } = tokenReport(token({ symbol: "<b>FREE</b>", name: "<script>x</script>" }));
    assert.ok(!html.includes("<script>"));
    assert.ok(html.includes("&lt;script&gt;"));
  });

  it("lists each evidence link only once", () => {
    const ev = [{ label: "Pool", href: "https://www.geckoterminal.com/solana/pools/P" }];
    const { html } = tokenReport(token({ signals: [signal("dumping", "high", { evidence: ev }), signal("sell-pressure", "high", { evidence: ev })] }));
    assert.equal(html.split("geckoterminal.com/solana/pools/P").length - 1, 1);
  });

  it("says plainly when nothing was found, without promising anything", () => {
    const { html } = tokenReport(token());
    assert.match(html, /None of the checks found a problem/);
    assert.match(html, /Always check again/);
  });
});

describe("menus", () => {
  it("welcome menu buttons are valid Telegram buttons", async () => {
    const { welcomeMenu, CHECK_PROMPT, WALLET_PROMPT } = await import("../src/lib/bot-messages");
    const all = [...welcomeMenu("https://exitsentinel.vercel.app").buttons, ...CHECK_PROMPT.buttons, ...WALLET_PROMPT.buttons].flat();
    for (const b of all) {
      assert.ok(b.callback_data || b.url, `button "${b.text}" does nothing`);
      if (b.callback_data) assert.ok(Buffer.byteLength(b.callback_data) <= 64, b.callback_data);
    }
    assert.equal(welcomeMenu("").buttons.flat().some((b) => b.url), false); // no broken links without a site URL
  });

  it("settings show the current choice and offer the opposite digest switch", async () => {
    const { settingsMenu } = await import("../src/lib/bot-messages");
    const on = settingsMenu({ drop: 30, digest: true, digestHourUtc: 7 });
    assert.ok(on.buttons.flat().some((b) => b.text === "✅ 30%"));
    assert.ok(on.buttons.flat().some((b) => b.callback_data === "s:off"));
    assert.match(on.html, /07:00 UTC/);
    const off = settingsMenu({ drop: 20, digest: false, digestHourUtc: 7 });
    assert.ok(off.buttons.flat().some((b) => b.callback_data === "s:on"));
  });
});
