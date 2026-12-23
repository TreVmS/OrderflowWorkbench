/** Shared USD / price / coin-qty formatting for market tables and panels. */

export function fmtUsd(value: number | null | undefined): string {
  if (value == null) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

export function fmtUsdCompact(value: number | null | undefined): string {
  return fmtUsd(value);
}

/** Compact base-coin quantity (OI etc.) — never USD, never `$`. */
export function fmtCoins(value: number | null | undefined): string {
  if (value == null) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(0)}K`;
  if (abs >= 1) return `${sign}${abs.toFixed(0)}`;
  return `${sign}${abs.toFixed(4)}`;
}

export function fmtPrice(value: number | null | undefined): string {
  if (value == null) return "—";
  return value >= 1000
    ? value.toLocaleString("en-US", { maximumFractionDigits: 1 })
    : value.toFixed(value >= 1 ? 2 : 4);
}

export function fmtPct(value: number | null | undefined, digits = 2): string {
  if (value == null) return "—";
  const sign = value >= 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

export function fmtFunding(value: number | null | undefined): string {
  if (value == null) return "—";
  return `${(value * 100).toFixed(4)}%`;
}
