/** Browse folders for metrics (replaces opaque "platinum" / Indicators). */

export type MetricBrowseGroup = "price" | "volume" | "volatility";

const GROUPS: MetricBrowseGroup[] = ["price", "volume", "volatility"];

/** Prefer explicit family when it already is a browse group. */
export function metricBrowseGroup(input: {
  id: string;
  family?: string | null;
  label?: string | null;
  column?: string | null;
}): MetricBrowseGroup {
  const family = (input.family ?? "").toLowerCase();
  const id = input.id.toLowerCase();

  if (family === "volume") return "volume";
  if (family === "volatility") return "volatility";
  if (family === "price") {
    if (isVolatilityId(id)) return "volatility";
    return "price";
  }

  const hay = [input.id, input.label ?? "", input.column ?? "", family]
    .join(" ")
    .toLowerCase();

  // Volume before volatility — "volume_*" must not fall into vol.
  if (isVolumeId(hay)) return "volume";
  if (isVolatilityId(hay)) return "volatility";
  if (isPriceId(hay)) return "price";

  if (/funding|macd|rsi|sma|ema|close|high|low|return/.test(hay)) return "price";
  if (/oi|open_interest|liquidat|cvd|delta/.test(hay)) return "volume";

  return "price";
}

export function sortMetricBrowseGroups(names: string[]): string[] {
  return [...names].sort((a, b) => {
    const ia = GROUPS.indexOf(a as MetricBrowseGroup);
    const ib = GROUPS.indexOf(b as MetricBrowseGroup);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b);
  });
}

function isVolatilityId(hay: string): boolean {
  if (/volume/.test(hay)) return false;
  return (
    /\b(atr|realized_vol|realized_volatility|volatility|vol_of_vol|garman|parkinson)\b/.test(
      hay,
    ) || /(?:^|[_\s.])(?:realized_)?vol(?:atility)?(?:$|[_\s.\d])/.test(hay)
  );
}

function isVolumeId(hay: string): boolean {
  return /volume|cvd|open_interest|(?:^|[_\s.])oi(?:$|[_\s.])|oi_delta|liquidat|quote_volume|base_volume/.test(
    hay,
  );
}

function isPriceId(hay: string): boolean {
  return /rsi|macd|sma|ema|funding|price|return|momentum|trend/.test(hay);
}
