import { MINUTE_MS, roundHalfEven } from "@/lib/orderflow/footprint";
import type { FlowAlert, FlowAlertKind } from "@/lib/orderflow/wire";

export type TradeCols = {
  ts: number[];
  price: number[];
  qty: number[];
  side: (1 | -1)[];
};

/** Select the exact zero-based order statistic in expected O(n), mutating only a scratch array. */
function selectAt(values: number[], index: number): number {
  let lo = 0;
  let hi = values.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const a = values[lo];
    const b = values[mid];
    const c = values[hi];
    const pivot = a < b ? (b < c ? b : Math.max(a, c)) : (a < c ? a : Math.max(b, c));
    let left = lo;
    let right = hi;
    while (left <= right) {
      while (values[left] < pivot) left++;
      while (values[right] > pivot) right--;
      if (left <= right) {
        [values[left], values[right]] = [values[right], values[left]];
        left++;
        right--;
      }
    }
    if (index <= right) hi = right;
    else if (index >= left) lo = left;
    else return values[index];
  }
  return values[lo];
}

function quantile(values: number[], q: number): number {
  if (!values.length) return 0;
  return selectAt(values, Math.min(values.length - 1, Math.floor(q * (values.length - 1))));
}

function idOf(symbol: string, kind: FlowAlertKind, minute: number, side: 1 | -1, price: number): string {
  return `${symbol}|${kind}|${minute}|${side}|${price.toPrecision(8)}`;
}

/**
 * Scan a trade window the way a tape reader would: stacked aggression,
 * absorption at the extreme, and prints that dwarf the local tape.
 */
export function scanTrades(
  symbol: string,
  cols: TradeCols,
  from: number,
  to: number,
  step: number,
): FlowAlert[] {
  if (!(step > 0) || to <= from) return [];
  const a = lowerBound(cols.ts, from);
  const b = lowerBound(cols.ts, to);
  if (b - a < 8) return [];

  const qtys: number[] = [];
  for (let i = a; i < b; i++) qtys.push(cols.qty[i]);
  const whaleCut = Math.max(quantile(qtys, 0.995), quantile(qtys, 0.5) * 30, step > 1 ? 50 : 0.35);

  const out: FlowAlert[] = [];
  for (let i = a; i < b; i++) {
    const q = cols.qty[i];
    if (q < whaleCut) continue;
    const minute = Math.floor(cols.ts[i] / MINUTE_MS) * MINUTE_MS;
    out.push({
      id: idOf(symbol, "whale", minute, cols.side[i], cols.price[i]),
      ts: cols.ts[i],
      symbol,
      kind: "whale",
      side: cols.side[i],
      price: cols.price[i],
      qty: q,
    });
  }

  const lastComplete = Math.floor(to / MINUTE_MS) * MINUTE_MS;
  for (let back = 1; back <= 4; back++) {
  const barFrom = lastComplete - back * MINUTE_MS;
  const barTo = barFrom + MINUTE_MS;
  if (barFrom >= from) {
    const cells = new Map<number, { buy: number; sell: number }>();
    let open = 0;
    let close = 0;
    let high = -Infinity;
    let low = Infinity;
    let first = true;
    const start = lowerBound(cols.ts, barFrom);
    const end = lowerBound(cols.ts, barTo);
    for (let i = start; i < end; i++) {
      const px = cols.price[i];
      const idx = roundHalfEven(px / step);
      let c = cells.get(idx);
      if (!c) cells.set(idx, (c = { buy: 0, sell: 0 }));
      if (cols.side[i] === 1) c.buy += cols.qty[i];
      else c.sell += cols.qty[i];
      if (first) {
        open = px;
        first = false;
      }
      close = px;
      if (px > high) high = px;
      if (px < low) low = px;
    }
    if (cells.size >= 3) {
      const levels = [...cells.entries()].sort((x, y) => x[0] - y[0]);
      const avg = levels.reduce((s, [, c]) => s + c.buy + c.sell, 0) / levels.length;
      const minQty = avg * 0.25;
      const imb: { idx: number; side: 1 | -1 }[] = [];
      for (let i = 0; i < levels.length; i++) {
        const [idx, c] = levels[i];
        const below = levels[i - 1]?.[1];
        const above = levels[i + 1]?.[1];
        if (c.buy >= minQty && c.buy >= 3 * (below?.sell ?? 0)) imb.push({ idx, side: 1 });
        else if (c.sell >= minQty && c.sell >= 3 * (above?.buy ?? 0)) imb.push({ idx, side: -1 });
      }
      let run = 1;
      for (let i = 1; i <= imb.length; i++) {
        const same = i < imb.length && imb[i].side === imb[i - 1].side && imb[i].idx === imb[i - 1].idx + 1;
        if (same) run++;
        else {
          if (run >= 3) {
            const head = imb[i - run];
            const px = head.idx * step;
            out.push({
              id: idOf(symbol, "stacked", barFrom, head.side, px),
              ts: barTo - 1,
              symbol,
              kind: "stacked",
              side: head.side,
              price: px,
              qty: run,
            });
          }
          run = 1;
        }
      }
      const hi = roundHalfEven(high / step);
      const lo = roundHalfEven(low / step);
      const closeIdx = roundHalfEven(close / step);
      const top = cells.get(hi);
      const bot = cells.get(lo);
      if (top && top.buy + top.sell >= avg * 1.5 && closeIdx < hi) {
        out.push({
          id: idOf(symbol, "absorption", barFrom, -1, hi * step),
          ts: barTo - 1,
          symbol,
          kind: "absorption",
          side: -1,
          price: hi * step,
          qty: top.buy + top.sell,
        });
      } else if (bot && bot.buy + bot.sell >= avg * 1.5 && closeIdx > lo) {
        out.push({
          id: idOf(symbol, "absorption", barFrom, 1, lo * step),
          ts: barTo - 1,
          symbol,
          kind: "absorption",
          side: 1,
          price: lo * step,
          qty: bot.buy + bot.sell,
        });
      }
      void open;
    }
  }
  }
  return out;
}

function lowerBound(ts: number[], t: number): number {
  let lo = 0;
  let hi = ts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ts[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
