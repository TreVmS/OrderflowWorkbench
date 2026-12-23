"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import PaneViewModeToggle from "@/components/panels/PaneViewModeToggle";
import { useLocale } from "@/i18n/LocaleProvider";
import { PANE_DIST_N, paneDistModel, regimeText, type PaneDistModel } from "@/lib/chart/paneDist";
import { formatMetricValue } from "@/lib/formatMetricValue";

export { PANE_DIST_N };

/** Distribution of an indicator over its last n bars, for a bottom chart pane. Fills the cell. */
export default function PaneDistView({
  title,
  values,
  heightRem = 6.5,
  n = PANE_DIST_N,
  fill = false,
  color = "#7fb0ff",
  onResizePointerDown,
  onSwitchSeries,
  onViewModeChange,
  hideChrome = false,
}: {
  title: string;
  values: number[];
  heightRem?: number;
  n?: number;
  /** Stretch to the parent cell instead of a fixed rem height. */
  fill?: boolean;
  /** Indicator colour: the shape is drawn in it, so a pane reads as the same indicator in both modes. */
  color?: string;
  onResizePointerDown?: (e: React.PointerEvent) => void;
  onSwitchSeries?: () => void;
  onViewModeChange?: (mode: "series" | "distribution") => void;
  /** Parent already draws the legend badge. */
  hideChrome?: boolean;
}) {
  const ru = useLocale().locale === "ru";
  const plotRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 320, h: 72 });

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const w = Math.max(120, Math.floor(r.width));
      const h = Math.max(48, Math.floor(r.height));
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const model = useMemo(() => paneDistModel(values, n), [values, n]);

  const setMode = onViewModeChange ?? (onSwitchSeries ? (m: "series" | "distribution") => {
    if (m === "series") onSwitchSeries();
  } : undefined);

  return (
    <div
      className="relative flex h-full min-h-0 flex-col overflow-hidden bg-[#0a0a0a]"
      // In a cell the parent decides the height; a fixed min-height used to push the shape below the cell edge.
      style={fill ? { height: "100%" } : { height: `${heightRem}rem`, minHeight: `${heightRem}rem` }}
    >
      {onResizePointerDown && (
        <div
          role="separator"
          aria-orientation="horizontal"
          className="absolute inset-x-0 top-0 z-40 h-1.5 cursor-ns-resize touch-none select-none hover:bg-accent/20"
          onPointerDown={onResizePointerDown}
        />
      )}

      {!hideChrome && (
        <div className="pointer-events-auto absolute left-1.5 top-1.5 z-40 flex max-w-[calc(100%-5.5rem)] items-center gap-1.5 rounded-md border border-white/[0.06] bg-[#0f131c]/92 px-2 py-1 shadow-[0_2px_8px_rgba(0,0,0,0.5)]">
          <span className="min-w-0 truncate text-[12px] font-semibold leading-none text-[#e6e9ef]">{title}</span>
          {setMode && <PaneViewModeToggle viewMode="distribution" onChange={setMode} />}
        </div>
      )}

      <span
        className="pointer-events-none absolute right-2 top-2 z-30 font-mono text-ui-xs leading-none text-[#5d606b]"
        title={ru ? `Распределение значений индикатора за последние ${n} баров` : `Indicator values over the last ${n} bars`}
      >
        {model ? (ru ? `${model.n} бар.` : `${model.n} bars`) : ""}
      </span>

      {/* Top padding clears the legend badge, so the peak of the shape is never hidden under it. */}
      <div ref={plotRef} className="min-h-0 flex-1 pt-7">
        {model ? (
          <PaneDistChart model={model} width={size.w} height={Math.max(24, size.h - 28)} color={color} ru={ru} />
        ) : (
          <div className="flex h-full items-center justify-center font-mono text-ui-xs text-[#5d606b]">
            {ru ? "Нужно не меньше 5 значений" : "Needs at least 5 values"}
          </div>
        )}
      </div>
    </div>
  );
}

function PaneDistChart({
  model: m,
  width,
  height,
  color,
  ru,
}: {
  model: PaneDistModel;
  width: number;
  height: number;
  color: string;
  ru: boolean;
}) {
  const clipId = useId();
  const padX = 8;
  // A squeezed pane keeps the shape and drops the value row under it.
  const axisH = height < 48 ? 0 : 14;
  const plotW = Math.max(1, width - padX * 2);
  const plotH = Math.max(1, height - axisH - 2);
  const base = plotH;
  const span = m.xMax - m.xMin || 1;
  const toX = (v: number) => padX + ((v - m.xMin) / span) * plotW;
  const toY = (d: number) => base - (d / m.peak) * plotH * 0.92;

  const line = m.curve.map((p, i) => `${i ? "L" : "M"}${toX(p.x).toFixed(1)} ${toY(p.d).toFixed(1)}`).join(" ");
  const area = `${line} L${toX(m.xMax).toFixed(1)} ${base} L${toX(m.xMin).toFixed(1)} ${base} Z`;
  const cur = m.current;
  const curX = cur != null ? toX(cur) : null;
  const curBin = cur != null ? m.bins.findIndex((b, i) => cur >= b.from && (cur < b.to || i === m.bins.length - 1)) : -1;
  const medX = toX(m.p50);

  // Label of the current value sits beside its line, on the side with more room.
  const labelRight = curX != null && curX < width * 0.55;
  const room = curX == null ? 0 : (labelRight ? width - curX : curX) - 10;
  const pct = m.percentile != null ? `p${Math.round(m.percentile * 100)}` : "";
  const curLabel =
    cur != null && m.regime
      ? [`${formatMetricValue(cur)} · ${pct} · ${regimeText(m.regime, ru)}`, `${formatMetricValue(cur)} · ${pct}`, pct].find(
          (text) => text.length * 5.6 <= room,
        ) ?? null
      : null;

  const minText = formatMetricValue(m.min);
  const maxText = formatMetricValue(m.max);
  const medText = `${ru ? "мед." : "med"} ${formatMetricValue(m.p50)}`;
  // Median label only when it does not run into the min/max labels at the edges.
  const medRoom = medX - padX > minText.length * 6 + 30 && width - padX - medX > maxText.length * 6 + 30;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block" role="img" aria-label={curLabel ?? undefined}>
      <defs>
        <clipPath id={clipId}>
          <path d={area} />
        </clipPath>
      </defs>

      {m.bins.map((b, i) =>
        b.count ? (
          <rect
            key={i}
            x={toX(b.from) + 0.5}
            y={base - (b.count / m.maxCount) * plotH * 0.8}
            width={Math.max(1, toX(b.to) - toX(b.from) - 1)}
            height={(b.count / m.maxCount) * plotH * 0.8}
            fill={color}
            opacity={i === curBin ? 0.42 : 0.16}
          />
        ) : null,
      )}

      <path d={area} fill={color} opacity={0.08} />
      {/* Middle half of the window (25th..75th percentile), shaded only under the curve. */}
      <rect x={toX(m.p25)} y={0} width={Math.max(0, toX(m.p75) - toX(m.p25))} height={base} fill="#ffffff" opacity={0.06} clipPath={`url(#${clipId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />

      <line x1={medX} x2={medX} y1={toY(m.peak) - 2} y2={base} stroke="#787b86" strokeDasharray="2 3" strokeWidth={1} />
      <line x1={padX} x2={width - padX} y1={base + 0.5} y2={base + 0.5} stroke="#1b1f2a" strokeWidth={1} />

      {curX != null && (
        <g>
          <line x1={curX} x2={curX} y1={2} y2={base} stroke="#e6e9ef" strokeWidth={1.2} opacity={0.9} />
          <circle cx={curX} cy={toY(m.curve.reduce((best, p) => (Math.abs(p.x - cur!) < Math.abs(best.x - cur!) ? p : best)).d)} r={3} fill="#0a0a0a" stroke="#e6e9ef" strokeWidth={1.4} />
          {curLabel && (
            <text
              x={labelRight ? curX + 5 : curX - 5}
              y={10}
              textAnchor={labelRight ? "start" : "end"}
              className="font-mono"
              style={{ fontSize: 9, fill: "#b2b5be" }}
            >
              {curLabel}
            </text>
          )}
        </g>
      )}

      {axisH > 0 && (
        <text x={padX} y={height - 3} className="font-mono" style={{ fontSize: 9, fill: "#5d606b" }}>
          {minText}
        </text>
      )}
      {axisH > 0 && medRoom && (
        <text x={medX} y={height - 3} textAnchor="middle" className="font-mono" style={{ fontSize: 9, fill: "#787b86" }}>
          {medText}
        </text>
      )}
      {axisH > 0 && (
        <text x={width - padX} y={height - 3} textAnchor="end" className="font-mono" style={{ fontSize: 9, fill: "#5d606b" }}>
          {maxText}
        </text>
      )}
    </svg>
  );
}
