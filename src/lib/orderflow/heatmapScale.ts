/** Robust dynamic range for resting book quantities. Large windows use a log histogram for bounded work. */
export function heatmapScale(values: readonly number[]) {
  let count = 0;
  let min = Number.POSITIVE_INFINITY;
  let peak = 0;
  for (const value of values) {
    if (!Number.isFinite(value) || value <= 0) continue;
    count++;
    min = Math.min(min, value);
    peak = Math.max(peak, value);
  }
  if (!count) return { low: 0, high: 1, peak: 1 };
  if (count <= 4_096 || min === peak) {
    const sorted = values.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
    return {
      low: sorted[Math.floor((sorted.length - 1) * 0.1)],
      high: sorted[Math.floor((sorted.length - 1) * 0.975)],
      peak,
    };
  }

  // Quantile bin width is below 0.4% in log space, while peak remains exact.
  const BIN_COUNT = 4_096;
  const logMin = Math.log1p(min);
  const logRange = Math.log1p(peak) - logMin;
  if (!(logRange > 0)) return { low: min, high: peak, peak };
  const counts = new Uint32Array(BIN_COUNT);
  const binMin = new Float64Array(BIN_COUNT);
  const binMax = new Float64Array(BIN_COUNT);
  binMin.fill(Number.POSITIVE_INFINITY);
  for (const value of values) {
    if (!Number.isFinite(value) || value <= 0) continue;
    const bin = Math.min(BIN_COUNT - 1, Math.floor(((Math.log1p(value) - logMin) / logRange) * BIN_COUNT));
    counts[bin]++;
    binMin[bin] = Math.min(binMin[bin], value);
    binMax[bin] = Math.max(binMax[bin], value);
  }
  const lowTarget = Math.floor((count - 1) * 0.1);
  const highTarget = Math.floor((count - 1) * 0.975);
  let cumulative = 0;
  let low = min;
  let high = peak;
  let lowFound = false;
  for (let bin = 0; bin < BIN_COUNT; bin++) {
    if (!counts[bin]) continue;
    const next = cumulative + counts[bin];
    if (!lowFound && lowTarget < next) {
      low = binMin[bin];
      lowFound = true;
    }
    if (highTarget < next) {
      high = binMax[bin];
      break;
    }
    cumulative = next;
  }
  return { low, high, peak };
}

/** Map quantity to the black → blue → ice → white palette without percentile ties turning white. */
export function heatmapLevel(qty: number, low: number, high: number, peak: number, gain: number) {
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  const lo = Math.log1p(Math.max(0, low));
  const hi = Math.log1p(Math.max(0, high));
  const exposure = Math.max(0.5, Math.min(3, gain));
  const peakLog = Math.log1p(Math.max(high, peak));
  if (hi - lo < 1e-9) {
    if (qty <= high || peakLog - hi < 1e-9) return 0.52;
    const tail = Math.max(0, Math.min(1, (Math.log1p(qty) - hi) / (peakLog - hi)));
    return 0.52 + Math.pow(tail, 1 / exposure) * 0.48;
  }
  const normalized = Math.max(0, Math.min(1, (Math.log1p(qty) - lo) / (hi - lo)));
  const base = Math.pow(normalized, 1 / exposure) * 0.84;
  if (qty <= high || peakLog - hi < 1e-9) return base;
  const tail = Math.max(0, Math.min(1, (Math.log1p(qty) - hi) / (peakLog - hi)));
  return 0.84 + Math.pow(tail, 1 / exposure) * 0.16;
}

/** Shares of the brightest cells the legend names: top 1%, 5%, 10% and 20%. */
export const HEAT_TOP_SHARES = [0.01, 0.05, 0.1, 0.2] as const;

/**
 * Quantity thresholds for the top shares of non-empty cells in the window, so
 * the legend states brightness as a rank among visible levels, not a raw size.
 * Large windows are sampled evenly (at most 20k values), which moves a
 * threshold by well under one percentile.
 */
export function heatmapTopThresholds(values: readonly number[], shares: readonly number[] = HEAT_TOP_SHARES): number[] {
  const positive: number[] = [];
  const stride = Math.max(1, Math.floor(values.length / 20_000));
  for (let i = 0; i < values.length; i += stride) {
    const v = values[i];
    if (Number.isFinite(v) && v > 0) positive.push(v);
  }
  if (!positive.length) return shares.map(() => 0);
  positive.sort((a, b) => a - b);
  return shares.map((s) => positive[Math.min(positive.length - 1, Math.max(0, Math.floor((positive.length - 1) * (1 - s))))]);
}
