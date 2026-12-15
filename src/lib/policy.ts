export const presets = {
  conservative: { drop: 10, liquidity: 15, creator: 500, cost: 2 },
  balanced: { drop: 20, liquidity: 30, creator: 1000, cost: 5 },
  aggressive: { drop: 35, liquidity: 45, creator: 5000, cost: 10 },
};
export type Policy = typeof presets.balanced;
export function parsePolicy(text: string): Policy | null {
  const name = text.trim().toLowerCase();
  if (Object.hasOwn(presets, name))
    return presets[name as keyof typeof presets];
  const parts = name.match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\d+)$/);
  if (!parts) return null;
  const [drop, liquidity, creator, cost] = parts.slice(1).map(Number);
  if (
    drop < 5 ||
    drop > 90 ||
    liquidity < 5 ||
    liquidity > 90 ||
    creator < 1 ||
    creator > 10000000 ||
    cost < 1 ||
    cost > 90
  )
    return null;
  return { drop, liquidity, creator, cost };
}
// Restricted grammar. Never interpret arbitrary questions as permission to save.
export function requestedPolicy(text: string, base: Policy) {
  const clean = text.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1");
  const next = { ...base };
  if (!/^alert me (if|when|whenever) /.test(clean)) return null;
  for (const clause of clean
    .replace(/^alert me (?:if|when|whenever) /, "")
    .replace(/[.!]$/, "")
    // Clauses are separated by commas and/or "and" / "or".
    .split(/\s*,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+/)
    .filter(Boolean)) {
    const match = clause.match(
      /^(?:when |if )?(?:the |a |my )?(creator sells?|liquidity (?:falls?|drops?)|price (?:falls?|drops?)|exit costs?|exit cost (?:exceeds?|is over|is above|goes above|rises above)|selling my position would cost)\s+(?:(?:by|over|more than|above|exceeds?) )?(\$?)(\d+)(%?)$/,
    );
    if (!match) return null;
    const [, label, currency, num, percent] = match;
    const key = label.startsWith("creator")
      ? "creator"
      : label.startsWith("liquidity")
        ? "liquidity"
        : label.startsWith("price")
          ? "drop"
          : "cost";
    if (key === "creator" ? !currency || percent : currency || !percent)
      return null;
    next[key] = Number(num);
  }
  return parsePolicy(policyCode(next));
}
export const policyCode = (p: Policy) =>
  [p.drop, p.liquidity, p.creator, p.cost].join(" ");
export const describe = (p: Policy) =>
  `Price drop ${p.drop}% from high · liquidity loss ${p.liquidity}% since last check · creator sales $${p.creator} in 24h · estimated exit cost ${p.cost}% (one scanned holding per wallet per check, rotating). Standard token risk checks stay on.`;
