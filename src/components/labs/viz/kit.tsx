"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { niceTicks } from "@/lib/chart/nativeMath";

/** Workbench palette for Labs charts: blue for gain, red for loss, amber for limits. */
export const C = {
  up: "#2677fe",
  upText: "#7fb0ff",
  down: "#f0465a",
  downText: "#ff8a97",
  warn: "#f5b23d",
  grid: "rgba(255,255,255,.07)",
  axis: "rgba(255,255,255,.18)",
  label: "#788292",
  text: "#c9d3e2",
  white: "#f0f4fa",
  panel: "#050608",
};

export type Scale = ((v: number) => number) & { domain: [number, number]; range: [number, number]; invert: (px: number) => number };

export function linear(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  const f = ((v: number) => r0 + (v - d0) * k) as Scale;
  f.domain = domain;
  f.range = range;
  f.invert = (px: number) => (k ? d0 + (px - r0) / k : d0);
  return f;
}

export function logScale(domain: [number, number], range: [number, number]): Scale {
  const l = linear([Math.log10(domain[0]), Math.log10(domain[1])], range);
  const f = ((v: number) => l(Math.log10(Math.max(1e-12, v)))) as Scale;
  f.domain = domain;
  f.range = range;
  f.invert = (px: number) => 10 ** l.invert(px);
  return f;
}

export const ticks = (lo: number, hi: number, n = 5) => niceTicks(lo, hi, n);

/** Width of a container, so charts draw in real pixels and keep text crisp. */
export function useWidth<T extends HTMLElement>(fallback = 600) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(Math.max(120, Math.round(el.clientWidth)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Responsive SVG of a fixed height; children get the measured width. */
export function Chart({ height, label, children, className = "" }: { height: number; label: string; children: (w: number) => ReactNode; className?: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  return (
    <div ref={ref} className={`relative w-full ${className}`}>
      <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={label} className="block select-none font-mono">
        {children(w)}
      </svg>
    </div>
  );
}

export function GridX({ scale, values, y0, y1, format, labelY, anchor = "middle" }: { scale: Scale; values: number[]; y0: number; y1: number; format: (v: number) => string; labelY?: number; anchor?: "start" | "middle" | "end" }) {
  return (
    <g>
      {values.map((v) => (
        <g key={v}>
          <line x1={scale(v)} x2={scale(v)} y1={y0} y2={y1} stroke={C.grid} />
          {labelY != null && <text x={scale(v)} y={labelY} fill={C.label} fontSize={10} textAnchor={anchor}>{format(v)}</text>}
        </g>
      ))}
    </g>
  );
}

export function GridY({ scale, values, x0, x1, format, labelX, anchor = "end" }: { scale: Scale; values: number[]; x0: number; x1: number; format: (v: number) => string; labelX?: number; anchor?: "start" | "end" }) {
  return (
    <g>
      {values.map((v) => (
        <g key={v}>
          <line x1={x0} x2={x1} y1={scale(v)} y2={scale(v)} stroke={C.grid} />
          {labelX != null && <text x={labelX} y={scale(v) + 3} fill={C.label} fontSize={10} textAnchor={anchor}>{format(v)}</text>}
        </g>
      ))}
    </g>
  );
}

/** Small legend row under a chart. */
export function Legend({ items }: { items: { color: string; label: string; dash?: boolean; area?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 px-3 pb-2 font-mono text-ui-xs text-neon-ash">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          {i.area ? <span className="h-2 w-3 rounded-[2px]" style={{ background: i.color }} /> : <span className="h-0 w-3.5 border-t-2" style={{ borderColor: i.color, borderStyle: i.dash ? "dashed" : "solid" }} />}
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Horizontal probability meter with an optional reference mark. */
export function Meter({ value, mark, color = C.up, markLabel }: { value: number | null | undefined; mark?: number | null; color?: string; markLabel?: string }) {
  const v = value == null || !Number.isFinite(value) ? 0 : Math.max(0, Math.min(1, value));
  return (
    <div className="relative h-2 rounded-full bg-white/[.06]">
      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${v * 100}%`, background: color, opacity: 0.75 }} />
      {mark != null && Number.isFinite(mark) && <div className="absolute -inset-y-1 w-px bg-white" style={{ left: `${Math.max(0, Math.min(1, mark)) * 100}%` }} title={markLabel} />}
    </div>
  );
}

/** Moves label baselines apart so that close price marks stay readable. */
export function placeLabels(ys: number[], gap = 12): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) if (order[k].y - order[k - 1].y < gap) order[k].y = order[k - 1].y + gap;
  const out = [...ys];
  for (const o of order) out[o.i] = o.y;
  return out;
}
