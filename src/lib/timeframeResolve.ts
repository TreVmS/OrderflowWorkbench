/** Ordered pipeline timeframes for nearest-TF fallback. */
const TF_ORDER = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d", "1w"] as const;

function tfIndex(tf: string): number {
  const i = TF_ORDER.indexOf(tf as (typeof TF_ORDER)[number]);
  return i >= 0 ? i : TF_ORDER.length;
}

export interface ResolvedTimeframe {
  /** Timeframe used for the API request */
  pipelineTf: string;
  /** Chart / user-selected timeframe */
  requestedTf: string;
  /** True when pipelineTf !== requestedTf */
  isFallback: boolean;
}

/**
 * Pick pipeline TF: exact chart match, else nearest available, else first available.
 */
export function resolvePipelineTimeframe(
  chartTimeframe: string,
  available: string[],
): ResolvedTimeframe {
  if (available.length === 0) {
    return { pipelineTf: chartTimeframe, requestedTf: chartTimeframe, isFallback: false };
  }
  if (available.includes(chartTimeframe)) {
    return { pipelineTf: chartTimeframe, requestedTf: chartTimeframe, isFallback: false };
  }
  const target = tfIndex(chartTimeframe);
  const sorted = [...available].sort((a, b) => tfIndex(a) - tfIndex(b));
  let nearest = sorted[0];
  let bestDist = Math.abs(tfIndex(nearest) - target);
  for (const tf of sorted) {
    const dist = Math.abs(tfIndex(tf) - target);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = tf;
    }
  }
  return { pipelineTf: nearest, requestedTf: chartTimeframe, isFallback: true };
}

export function tfLabel(resolved: ResolvedTimeframe): string {
  if (!resolved.isFallback) return resolved.pipelineTf;
  return `${resolved.pipelineTf} (chart ${resolved.requestedTf})`;
}
