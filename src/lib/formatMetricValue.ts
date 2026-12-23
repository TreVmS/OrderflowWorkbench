/** Fixed decimals for tiny values — avoid scientific notation (e.g. 2.55e-5). */
function formatTinyDecimal(value: number, abs: number): string {
  const digits =
    abs >= 1e-6 ? 8 : abs >= 1e-8 ? 10 : abs >= 1e-10 ? 12 : 14;
  return value.toFixed(digits).replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1");
}

/** Last finite sample, scanning newest-first (points are usually already in bar order). */
export function latestPointValue(
  points?: Array<{ ts_open: string; value: number | null }> | null,
): number | null {
  if (!points?.length) return null;
  for (let i = points.length - 1; i >= 0; i--) {
    const v = points[i]?.value;
    if (v != null && Number.isFinite(v)) return v;
  }
  return null;
}

/** Adaptive formatting for small TA values (ATR, MACD) vs large Coinglass USD metrics. */
export function formatMetricValue(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(2)}K`;
  if (abs >= 100) return value.toFixed(2);
  if (abs >= 1) return value.toFixed(4);
  if (abs >= 0.01) return value.toFixed(4);
  if (abs >= 0.0001) return value.toFixed(6);
  if (abs === 0) return "0";
  return formatTinyDecimal(value, abs);
}

/**
 * Short Y-axis ticks so every pane keeps the same right-scale gutter width.
 * Cap length so LWC does not expand `minimumWidth` past CHART_PRICE_SCALE_WIDTH.
 */
export function formatAxisTick(value: number): string {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  if (abs >= 100) return value.toFixed(1);
  if (abs >= 10) return value.toFixed(2);
  if (abs >= 1) return value.toFixed(2);
  if (abs >= 0.01) return value.toFixed(3);
  if (abs >= 0.0001) return value.toFixed(4);
  if (abs === 0) return "0";
  // Axis ticks stay compact but still decimal (not scientific).
  if (abs >= 1e-6) return value.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  if (abs >= 1e-8) return value.toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
  return value.toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
}

export function metricPricePrecision(values: Array<number | null | undefined>): number {
  const absValues = values
    .filter((v): v is number => v != null && !Number.isNaN(v) && v !== 0)
    .map((v) => Math.abs(v));
  if (absValues.length === 0) return 4;
  const min = Math.min(...absValues);
  if (min >= 1) return 4;
  if (min >= 0.01) return 4;
  if (min >= 0.0001) return 6;
  return 8;
}

/** LWC priceFormat — compact ticks so stacked panes share one plot width. */
export function metricAxisPriceFormat(_values?: Array<number | null | undefined>): {
  type: "custom";
  formatter: (value: number) => string;
} {
  return {
    type: "custom",
    formatter: formatAxisTick,
  };
}
