export type FanPriceRange = { min: number; max: number };

/** Preserve the fan's central viewing range; outliers must not flatten the bands. */
export function fanPriceRange(closes: readonly number[], p05: readonly number[], p95: readonly number[]): FanPriceRange | null {
  let low = Infinity, high = -Infinity;
  for (const series of [closes, p05, p95]) {
    for (const price of series) {
      if (!Number.isFinite(price) || price <= 0) continue;
      low = Math.min(low, price);
      high = Math.max(high, price);
    }
  }
  if (!Number.isFinite(low)) return null;
  const pad = (high - low) * 0.06 || low * 0.005;
  const min = Math.max(Number.MIN_VALUE, low - pad), max = high + pad;
  return Number.isFinite(max) && max > min ? { min, max } : null;
}

/** Every returned value is accounted for. A sample outside the plotted domain is
 * counted separately, not dropped or moved to an edge price that it didn't reach. */
export function terminalPriceHistogram(values: readonly unknown[], { min, max }: FanPriceRange) {
  const bins: number[] = Array.from({ length: 32 }, () => 0);
  let below = 0, inside = 0, above = 0, unavailable = 0;
  for (const price of values) {
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) unavailable++;
    else if (price < min) below++;
    else if (price > max) above++;
    else {
      const bin = Math.min(bins.length - 1, Math.floor(((price - min) / (max - min)) * bins.length));
      bins[bin]++;
      inside++;
    }
  }
  return { bins, below, inside, above, unavailable, usable: below + inside + above };
}
