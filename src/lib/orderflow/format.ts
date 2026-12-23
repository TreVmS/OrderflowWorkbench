/** Orderflow palette — Workbench brand blue for aggressive buying, coral for selling. */
export const OF = {
  bg: "#040914",
  panel: "#080f1c",
  grid: "rgba(142,182,242,0.09)",
  gridStrong: "rgba(142,182,242,0.16)",
  text: "#f5f4f9",
  muted: "#92a4bf",
  faint: "#4a4d55",
  buy: "#2677fe",
  buyRgb: "38,119,254",
  buyText: "#7fb0ff",
  sell: "#f0465a",
  sellRgb: "240,70,90",
  sellText: "#ff8a97",
  poc: "#c5e1ff",
  va: "rgba(38,119,254,0.55)",
  absorption: "#ffb020",
  naked: "rgba(245,244,249,0.45)",
  live: "rgba(38,119,254,0.35)",
} as const;

/**
 * Basis in basis points. Feed stores mark − index as a price difference.
 * A legacy return-space value without an index is scaled by 10_000.
 */
export function basisBp(basis: number | null, index: number | null): number | null {
  if (basis == null || !Number.isFinite(basis)) return null;
  if (index != null && Number.isFinite(index) && index > 0) return (basis / index) * 10_000;
  if (Math.abs(basis) <= 1) return basis * 10_000;
  return null;
}

export function decimalsForStep(step: number): number {
  if (!(step > 0)) return 2;
  const s = step.toString();
  if (s.includes("e-")) return Number(s.split("e-")[1]);
  const dot = s.indexOf(".");
  return dot < 0 ? 0 : s.length - dot - 1;
}

export function fmtPrice(p: number, decimals: number): string {
  return p.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Compact quantity for footprint cells: 0.004, 1.25, 12.5, 125, 1.25K, 12.5K, 1.25M. */
export function fmtQty(q: number): string {
  const a = Math.abs(q);
  if (a === 0) return "0";
  if (a >= 1e9) return `${(q / 1e9).toFixed(a >= 1e10 ? 1 : 2)}B`;
  if (a >= 1e6) return `${(q / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e4) return `${(q / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K`;
  if (a >= 1000) return `${(q / 1e3).toFixed(2)}K`;
  if (a >= 100) return q.toFixed(0);
  if (a >= 10) return q.toFixed(1);
  if (a >= 1) return q.toFixed(2);
  if (a >= 0.01) return q.toFixed(3);
  return q.toPrecision(2);
}

export function fmtSigned(q: number): string {
  return q > 0 ? `+${fmtQty(q)}` : fmtQty(q);
}

export function fmtUsd(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v.toFixed(0)}`;
}

export function fmtClock(ts: number, seconds = false): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (!seconds) return `${hh}:${mm}`;
  return `${hh}:${mm}:${String(d.getSeconds()).padStart(2, "0")}`;
}
