import { readCalls, setJson } from "./store";
import { hour, sampleCall } from "./outcomes";
import { tokenPrices } from "./coingecko";
export async function measure() {
  const now = Date.now();
  const open = (await readCalls()).filter(
    ({ call: c }) => c.price && !c.samples[24] && now - c.at <= 24.5 * hour,
  );
  const mints = [...new Set(open.map((x) => x.call.mint))];
  for (let i = 0; i < mints.length; i += 30) {
    if (Date.now() - now > 10000) break;
    const prices = await tokenPrices(mints.slice(i, i + 30));
    const time = Date.now();
    if (time - now > 12000) return;
    await Promise.all(
      open
        .filter(({ call: c }) => prices[c.mint] > 0)
        .map(({ call: c, key }) =>
          setJson(key, sampleCall(c, prices[c.mint], time), 30 * 86400),
        ),
    );
  }
}
