import { classifyCurrent, kdeAt, kdeBandwidth, quantile, type DistRegime } from "@/components/chart/EmpiricalDistChart";

/** Bars of history an indicator pane's distribution is drawn from. */
export const PANE_DIST_N = 240;

export type PaneDistModel = {
  n: number;
  xMin: number;
  xMax: number;
  bins: { from: number; to: number; count: number }[];
  maxCount: number;
  curve: { x: number; d: number }[];
  peak: number;
  p25: number;
  p50: number;
  p75: number;
  min: number;
  max: number;
  current: number | null;
  /** Share of the window below the current value, 0..1. */
  percentile: number | null;
  regime: DistRegime | null;
};

/**
 * Histogram and smoothed density of the last `n` finite values. The x range is the 1st..99th
 * percentile widened to the current value, so one outlier does not squeeze the whole shape.
 */
export function paneDistModel(values: number[], n = PANE_DIST_N): PaneDistModel | null {
  const pts = values.filter((v) => Number.isFinite(v)).slice(-n);
  if (pts.length < 5) return null;
  const current = pts[pts.length - 1]!;
  const sorted = [...pts].sort((a, b) => a - b);
  const min = sorted[0]!;
  const max = sorted[sorted.length - 1]!;
  let lo = Math.min(quantile(sorted, 0.01), current);
  let hi = Math.max(quantile(sorted, 0.99), current);
  if (!(hi > lo)) {
    const pad = Math.abs(lo) * 0.01 || 1e-9;
    lo -= pad;
    hi += pad;
  }
  const pad = (hi - lo) * 0.06;
  const xMin = lo - pad;
  const xMax = hi + pad;
  const span = xMax - xMin;

  const binCount = Math.min(28, Math.max(10, Math.round(Math.sqrt(pts.length) * 1.4)));
  const width = span / binCount;
  const counts = new Array<number>(binCount).fill(0);
  for (const v of pts) {
    const i = Math.min(binCount - 1, Math.max(0, Math.floor((v - xMin) / width)));
    counts[i]! += 1;
  }
  const bins = counts.map((count, i) => ({ from: xMin + i * width, to: xMin + (i + 1) * width, count }));

  const h = kdeBandwidth(pts);
  const steps = 96;
  const curve: { x: number; d: number }[] = [];
  let peak = 0;
  for (let i = 0; i <= steps; i++) {
    const x = xMin + (i / steps) * span;
    const d = kdeAt(x, pts, h);
    curve.push({ x, d });
    if (d > peak) peak = d;
  }

  const { regime, percentile } = classifyCurrent(current, sorted);
  return {
    n: pts.length,
    xMin,
    xMax,
    bins,
    maxCount: Math.max(1, ...counts),
    curve,
    peak: peak > 0 ? peak : 1,
    p25: quantile(sorted, 0.25),
    p50: quantile(sorted, 0.5),
    p75: quantile(sorted, 0.75),
    min,
    max,
    current,
    percentile,
    regime,
  };
}

export function regimeText(regime: DistRegime, ru: boolean): string {
  switch (regime) {
    case "typical":
      return ru ? "в обычном диапазоне" : "typical range";
    case "elevated":
      return ru ? "выше обычного" : "above typical";
    case "low":
      return ru ? "ниже обычного" : "below typical";
    case "extreme_high":
      return ru ? "редко высоко" : "rarely this high";
    case "extreme_low":
      return ru ? "редко низко" : "rarely this low";
  }
}
