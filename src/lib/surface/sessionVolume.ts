import type { TapeTrade } from "@/lib/orderflow/footprint";
import { priceLabel } from "./kinds";

/** Exact observed base quantities on a small time/price grid. A second with
 * no observed prints stays empty. No interpolation across gaps or venues. */
export function sessionVolume(tape: readonly TapeTrade[], tick: number) {
  if (tape.length < 2 || !(tick > 0)) return null;
  const end = Math.floor(Math.max(...tape.map(p => p.ts)) / 1000);
  const recent = tape.filter(p => p.ts >= (end - 59) * 1000);
  const start = Math.floor(Math.min(...recent.map(p => p.ts)) / 1000);
  if (start >= end) return null;
  const lo = Math.min(...recent.map(p => p.price));
  const hi = Math.max(...recent.map(p => p.price));
  const step = tick * Math.max(1, Math.ceil((hi - lo) / (31 * tick)));
  const cols = Math.max(2, 1 + Math.floor((hi - lo) / step + 1e-8));
  const z: (number | null)[][] = Array.from({ length: end - start + 1 }, () => Array(cols).fill(null));
  for (const trade of recent) {
    const row = z[Math.floor(trade.ts / 1000) - start];
    const col = Math.floor((trade.price - lo) / step + 1e-8);
    if (row[0] === null) row.fill(0);
    row[col] = (row[col] ?? 0) + trade.qty;
  }
  return {
    xLabels: Array.from({ length: cols }, (_, i) => step >= 1 ? priceLabel(lo + i * step) : String(Number((lo + i * step).toPrecision(11)))),
    yLabels: z.map((_, i) => new Date((start + i) * 1000).toISOString().slice(11, 19)),
    z,
  };
}
