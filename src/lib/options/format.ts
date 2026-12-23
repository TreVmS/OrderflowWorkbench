import { fmtUsd } from "@/lib/orderflow/format";

export const OPT = {
  call: "#2677fe",
  callRgb: "38,119,254",
  callText: "#7fb0ff",
  put: "#f0465a",
  putRgb: "240,70,90",
  putText: "#ff8a97",
  zero: "#ffb020",
  spot: "#f5f4f9",
  grid: "rgba(255,255,255,0.05)",
  muted: "#797d86",
  faint: "#4a4d55",
} as const;

export function fmtUsdSigned(v: number|null): string {
  if(v===null||!Number.isFinite(v))return "—";
  if (v === 0) return "$0";
  return v > 0 ? `+${fmtUsd(v)}` : `−${fmtUsd(-v)}`;
}

export function fmtStrike(v: number): string {
  if (!Number.isFinite(v)) return "—";
  return v >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function fmtPct(v: number, digits = 2): string {
  const s = `${Math.abs(v).toFixed(digits)}%`;
  return v > 0 ? `+${s}` : v < 0 ? `−${s}` : s;
}

export function fmtAge(ms: number): string {
  if (!(ms >= 0)) return "—";
  if (ms < 1000) return "now";
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`;
  return `${Math.round(ms / 3_600_000)}h`;
}

export function fmtDte(days: number): string {
  if (days < 1) return `${Math.max(0, Math.round(days * 24))}h`;
  if (days < 60) return `${Math.round(days)}d`;
  return `${Math.round(days / 30)}mo`;
}

/** Canvas setup shared by the options charts. */
export function fitCanvas(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(1, Math.floor(w * dpr));
  const H = Math.max(1, Math.floor(h * dpr));
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }
  const ctx = canvas.getContext("2d");
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export const MONO = "var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, monospace";

export function niceTicks(lo: number, hi: number, count = 5): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

export function compactUsd(v: number): string {
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${sign}${(a / 1e3).toFixed(0)}K`;
  return `${sign}${a.toFixed(0)}`;
}

export const DTE_TICKS = [1, 3, 7, 14, 30, 60, 90, 180, 365];
