/**
 * Automatic footprint row size.
 *
 * A footprint is readable when a typical bar spans roughly a dozen rows: fewer
 * and the bid × ask split collapses into one or two cells, more and the rows are
 * too thin to read. The row multiplier is picked from the bars already loaded,
 * so it follows the asset (BTC versus a thin alt) and the timeframe.
 */
export const ROW_MULT_LADDER = [1, 2, 4, 5, 10, 20, 50, 100, 200, 500] as const;
/** Rows a median bar should span. */
export const TARGET_ROWS = 12;
/**
 * Bars used for the estimate: the latest four hours, at least 20 and at most 90
 * bars. Enough to skip one spike, recent enough that quiet hours earlier in the
 * history do not shrink the row on longer timeframes (15m used all 12 hours).
 */
export function sampleBars(tfMinutes = 1): number {
  const tf = tfMinutes > 0 ? tfMinutes : 1;
  return Math.min(90, Math.max(20, Math.ceil(240 / tf)));
}

export type RangeBar = { high: number; low: number; volume: number };

/** Median high − low of the latest bars that traded. Null when fewer than 5 such bars exist. */
export function medianBarRange(bars: readonly RangeBar[], tfMinutes = 1): number | null {
  const ranges: number[] = [];
  const sample = sampleBars(tfMinutes);
  for (let i = bars.length - 1; i >= 0 && ranges.length < sample; i--) {
    const b = bars[i];
    const r = b.high - b.low;
    if (b.volume > 0 && Number.isFinite(r) && r >= 0) ranges.push(r);
  }
  if (ranges.length < 5) return null;
  ranges.sort((a, b) => a - b);
  const mid = ranges.length >> 1;
  return ranges.length % 2 ? ranges[mid] : (ranges[mid - 1] + ranges[mid]) / 2;
}

/**
 * Row multiplier whose row count per median bar is closest to `target` on a
 * log scale. A median range of zero (a pinned price) keeps the finest row.
 */
export function autoRowMult(bars: readonly RangeBar[], baseStep: number, target = TARGET_ROWS, tfMinutes = 1): number | null {
  if (!(baseStep > 0)) return null;
  const range = medianBarRange(bars, tfMinutes);
  if (range == null) return null;
  if (range === 0) return ROW_MULT_LADDER[0];
  let best: number = ROW_MULT_LADDER[0];
  let bestErr = Number.POSITIVE_INFINITY;
  for (const m of ROW_MULT_LADDER) {
    const rows = range / (baseStep * m);
    const err = Math.abs(Math.log(Math.max(rows, 1e-9) / target));
    if (err < bestErr - 1e-12) {
      best = m;
      bestErr = err;
    }
  }
  return best;
}

/** Rows a median bar spans at a given multiplier, for the readout next to the step. */
export function rowsPerBar(bars: readonly RangeBar[], baseStep: number, mult: number, tfMinutes = 1): number | null {
  const range = medianBarRange(bars, tfMinutes);
  return range == null || !(baseStep > 0) || !(mult > 0) ? null : range / (baseStep * mult);
}

/** Finest row the footprint will request: 0.2 bp of price, and never below the tick. */
export const MIN_BASE_BPS = 0.2;

/**
 * A finer base step for quiet majors, where even the finest default row
 * (0.5 bp) leaves a median bar only a few rows tall. Returns null when the
 * current base already gives at least half the target rows or nothing finer
 * is allowed. The step is taken from the tick ladder (1, 2, 5 × 10^k ticks).
 */
export function finerBaseStep(
  bars: readonly RangeBar[],
  currentBase: number,
  tick: number,
  price: number,
  target = TARGET_ROWS,
  tfMinutes = 1,
): number | null {
  const range = medianBarRange(bars, tfMinutes);
  if (range == null || !(currentBase > 0) || !(tick > 0) || !(price > 0)) return null;
  if (range / currentBase >= target / 2) return null;
  const floor = Math.max(tick, (price * MIN_BASE_BPS) / 10_000);
  const want = Math.max(floor, range / target);
  let best: number | null = null;
  for (const mag of [1, 10, 100, 1000, 10000, 100000]) {
    for (const k of [1, 2, 5]) {
      const s = Number((tick * k * mag).toPrecision(10));
      if (s < floor * (1 - 1e-9) || s >= currentBase * (1 - 1e-9)) continue;
      if (best == null || Math.abs(Math.log(s / want)) < Math.abs(Math.log(best / want))) best = s;
    }
  }
  return best;
}
