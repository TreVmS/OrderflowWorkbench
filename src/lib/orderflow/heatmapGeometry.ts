import { MAX_SAMPLE_GAP_MS } from "./bookIntegrity";
import type { WireBook } from "./wire";

/** Price-level snapshots are admitted at their actual arrival/event time, not at the start of their 1s bin. */
export const HEATMAP_SLOT_MS = 1_000;

type PxRange = readonly [from: number, to: number];
type PriceBounds = readonly [low: number, high: number];
type TimedColumn = { newest: number };

export function heatmapTimeGeometry(start: number, span: number, width: number) {
  const timeAt = (x: number) => start + x * span / width;
  const pixelAt = (ts: number) => Math.ceil((ts - start) * width / span);

  function strip(ts: number, next?: number): PxRange | null {
    // Do not paint before the snapshot or stretch the last observation to "now".
    const until = next == null ? ts + HEATMAP_SLOT_MS : Math.min(next, ts + MAX_SAMPLE_GAP_MS);
    const left = Math.max(0, pixelAt(ts)), right = Math.min(width, pixelAt(until));
    return left < right ? [left, right] : null;
  }

  function observedAt<T extends TimedColumn>(columns: readonly T[], x: number): T | null {
    const pixel = Math.floor(x);
    if (pixel < 0 || pixel >= width) return null;
    // Latest sample at the start of this drawn pixel; use the same half-open strip as the painter.
    let lo = 0, hi = columns.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (pixelAt(columns[mid].newest) <= pixel) lo = mid + 1;
      else hi = mid;
    }
    const c = columns[lo - 1];
    if (!c) return null;
    const paint = strip(c.newest, columns[lo]?.newest);
    return paint && pixel >= paint[0] && pixel < paint[1] ? c : null;
  }

  return { timeAt, strip, observedAt };
}

export function heatmapPriceGeometry(center: number, step: number, rowHeight: number, height: number) {
  const centerBin = center / step;
  // Adjacent price bins share the same boundary at every zoom; no overlapping pixels.
  const top = (bin: number) => Math.ceil(height / 2 + (centerBin - bin - 0.5) * rowHeight);
  function strip(bin: number): PxRange | null {
    const start = Math.max(0, top(bin)), end = Math.min(height, top(bin - 1));
    return start < end ? [start, end] : null;
  }
  function binAt(y: number): number {
    const pixel = Math.floor(y);
    const bin = Math.ceil(centerBin + (height / 2 - pixel) / rowHeight - 0.5);
    // At a floating-point boundary, prefer the bin the painter actually used.
    if (pixel < top(bin)) return bin + 1;
    if (pixel >= top(bin - 1)) return bin - 1;
    return bin;
  }
  return { strip, binAt };
}

export function heatmapBidBin(price: number, step: number) { return Math.floor(price / step + 1e-9); }
export function heatmapAskBin(price: number, step: number) { return Math.ceil(price / step - 1e-9); }

/** Incoming sides are validated/sorted; an absent side never implies a wider window. */
export function heatmapSampleBounds(frame: WireBook, step: number): PriceBounds | null {
  const nearBid = frame.bids[0]?.[0], farBid = frame.bids.at(-1)?.[0];
  const nearAsk = frame.asks[0]?.[0], farAsk = frame.asks.at(-1)?.[0];
  if (farBid == null && farAsk == null) return null;
  const low = farBid == null ? Infinity : heatmapBidBin(farBid, step);
  const high = nearBid == null ? -Infinity : heatmapBidBin(nearBid, step);
  return [
    nearAsk == null ? low : Math.min(low, heatmapAskBin(nearAsk, step)),
    farAsk == null ? high : Math.max(high, heatmapAskBin(farAsk, step)),
  ];
}

type SampleColumn = TimedColumn & { oldest: number; bins: ReadonlyMap<number, number>; ranges: readonly PriceBounds[] };
export type HeatmapSampleRead =
  | { kind: "no_sample" | "resync" }
  | { kind: "outside" | "unprinted"; from: number; to: number }
  | { kind: "quantity"; qty: number; from: number; to: number };

export function readHeatmapCell(column: SampleColumn | null, bin: number, hole?: "no_samples" | "resync"): HeatmapSampleRead {
  if (hole === "resync") return { kind: "resync" };
  if (!column || hole === "no_samples") return { kind: "no_sample" };
  const from = column.oldest, to = column.newest;
  const qty = column.bins.get(bin);
  if (qty != null && qty > 0 && Number.isFinite(qty)) return { kind: "quantity", qty, from, to };
  const sampled = column.ranges.some(([low, high]) => bin >= low && bin <= high);
  return { kind: sampled ? "unprinted" : "outside", from, to };
}
