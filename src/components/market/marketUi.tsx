"use client";


/** Shared pieces of the Market board: panel frame, signed numbers, sparkline, range bar. */

/** Market sections use the shared kit panel. */
export { Panel } from "@/components/ui/kit";

export const toneClass = (v: number | null | undefined, eps = 0) =>
  v == null ? "text-neon-pewter" : v > eps ? "text-bull" : v < -eps ? "text-bear" : "text-neon-ash";

export function signed(v: number | null | undefined, digits = 2, suffix = "%"): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : ""}${v.toFixed(digits)}${suffix}`;
}

export function Signed({ value, digits = 2, suffix = "%", className = "" }: { value: number | null | undefined; digits?: number; suffix?: string; className?: string }) {
  return <span className={`font-mono tabular-nums ${toneClass(value)} ${className}`}>{signed(value, digits, suffix)}</span>;
}

export function Sparkline({ values, width = 96, height = 28, className = "" }: { values: number[]; width?: number; height?: number; className?: string }) {
  if (values.length < 2) return <span className={`inline-block ${className}`} style={{ width, height }} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`);
  const up = values[values.length - 1] >= values[0];
  const stroke = up ? "rgb(var(--tv-bull))" : "rgb(var(--tv-bear))";
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden="true">
      <polyline points={`0,${height} ${pts.join(" ")} ${width},${height}`} fill={up ? "rgb(var(--tv-bull) / 0.08)" : "rgb(var(--tv-bear) / 0.08)"} stroke="none" />
      <polyline points={pts.join(" ")} fill="none" stroke={stroke} strokeWidth="1.25" strokeLinejoin="round" />
    </svg>
  );
}

/** Where the price sits inside its 24h low–high range. */
export function RangeBar({ pos, width = 72 }: { pos: number | null | undefined; width?: number | "full" }) {
  if (pos == null) return <span className="font-mono text-neon-pewter">—</span>;
  const p = Math.max(0, Math.min(1, pos));
  const color = p >= 0.85 ? "bg-bull" : p <= 0.15 ? "bg-bear" : "bg-accent";
  return (
    <span className="relative inline-block h-1.5 rounded-full bg-white/[0.07] align-middle" style={{ width: width === "full" ? "100%" : width }} title={`${Math.round(p * 100)}%`}>
      <span className={`absolute top-1/2 h-2.5 w-[3px] -translate-y-1/2 rounded-sm ${color}`} style={{ left: `calc(${p * 100}% - 1.5px)` }} />
    </span>
  );
}

export function fmtAge(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** USDT perps read as the bare coin; other quotes keep their suffix so pairs stay distinct. */
export const shortSymbol = (s: string) => s.replace(/USDT$/, "");
