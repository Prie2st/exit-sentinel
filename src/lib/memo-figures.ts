// Turns memo text with citations ("…$0.000204 with a market cap of $200.3k [F1][F2]") into
// segments where each cited figure is tied to its own fact. Shared by the web memo (highlighted
// figures with a source card on hover) and the Telegram memo (figures as tappable links).

export type CitedFact = { id: string; text: string; source: { label: string; href: string } };
export type Segment = { text: string; fact?: CitedFact };

// A figure: a date, money, a percentage, a multiple or a plain number.
const FIGURE = /\d{4}-\d{2}-\d{2}|[−+-]?\$?\d[\d,]*(?:\.\d+)?(?:\s?[kMB])?(?:%|×|x\b)?(?:\/100)?/g;
// Numbers that are labels, not data: "24 hours", "7-day", "24h", "under 2% extra cost", "top 10".
const LABEL_AFTER = /^(\s?-?(hours?|days?|-hour|-day|h\b|d\b)|\s(extra|largest|most|wallets))/i;
const LABEL_BEFORE = /(top|last|the|its|over the last|under)\s$/i;

const digits = (s: string) => s.replace(/[^\d.]/g, "");

export function figures(text: string): RegExpMatchArray[] {
  return [...text.matchAll(FIGURE)].filter((m) => {
    const i = m.index ?? 0;
    const plain = /^\d{1,2}$/.test(m[0]) || /^\d%$/.test(m[0]);
    return !(plain && (LABEL_AFTER.test(text.slice(i + m[0].length)) || LABEL_BEFORE.test(text.slice(Math.max(0, i - 16), i))));
  });
}

/** Which cited fact a figure comes from: the one whose text contains the same number. */
function factFor(figure: string, cited: CitedFact[]): CitedFact | undefined {
  const d = digits(figure);
  if (!d || d === ".") return undefined;
  return cited.find((f) => figures(f.text).some((x) => digits(x[0]) === d));
}

/** Text → segments; citation markers are removed and cited figures carry their fact. */
export function linkFigures(text: string, byId: Map<string, CitedFact>): Segment[] {
  const norm = text.replace(/\[(F\d+(?:\s*,\s*F\d+)+)\]/g, (_, list: string) => list.split(/\s*,\s*/).map((x) => `[${x}]`).join(""));
  // Chunks of text, each with the citations right after it.
  const chunks: { text: string; cited: CitedFact[] }[] = [];
  for (const piece of norm.split(/((?:\s*\[F\d+\])+)/g)) {
    if (/^(\s*\[F\d+\])+$/.test(piece)) {
      const last = chunks[chunks.length - 1];
      if (last) last.cited.push(...[...piece.matchAll(/F\d+/g)].map((m) => byId.get(m[0])).filter((f): f is CitedFact => !!f));
    } else chunks.push({ text: piece, cited: [] });
  }
  const out: Segment[] = [];
  for (const c of chunks) {
    if (!c.cited.length) {
      out.push({ text: c.text });
      continue;
    }
    const found = figures(c.text);
    const linked = found.map((m) => ({ m, fact: factFor(m[0], c.cited) })).filter((x) => x.fact && x.m.index !== undefined);
    // Nothing matched: link the sentence's last number to its first citation.
    if (!linked.length && found.length) {
      const last = found[found.length - 1];
      linked.push({ m: last, fact: c.cited[0] });
    }
    let pos = 0;
    for (const { m, fact } of linked) {
      out.push({ text: c.text.slice(pos, m.index) });
      out.push({ text: m[0], fact });
      pos = m.index! + m[0].length;
    }
    out.push({ text: c.text.slice(pos) });
  }
  return out.filter((s) => s.text);
}
