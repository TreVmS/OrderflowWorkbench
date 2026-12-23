"use client";

import { useId, useMemo, useRef, useState, useEffect, type KeyboardEvent } from "react";

export type PlotSeries = {
  label: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
};

/** Equally spaced samples, including explicit nulls for missing observations.
 * Use a clock axis only when a provider supplies actual timestamps. */
export default function SeriesPlot({ lines, label, tick, format, axis = format, zero = false, className = "" }: {
  lines: PlotSeries[];
  label: string;
  tick: (index: number) => string;
  format: (v: number) => string;
  axis?: (v: number) => string;
  zero?: boolean;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  const host = useRef<HTMLDivElement>(null);
  const [{w, h}, setSize] = useState({w: 560, h: 206});
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      const height = Math.round(entry.contentRect.height);
      if (width && height) setSize({w: width, h: height});
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const {count, ticks, lo, hi, left} = useMemo(() => {
    const count = Math.max(0, ...lines.map(s => s.values.length));
    const values = lines.flatMap(s => s.values.filter((v): v is number => v != null && Number.isFinite(v)));
    if (!values.length) return {count: 0, ticks: [], lo: 0, hi: 1, left: 0};
    if (zero) values.push(0);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const gap = max - min || Math.max(Math.abs(min) * .02, .01);
    const raw = gap / Math.max(2, Math.min(6, Math.floor(h / 38)));
    const unit = 10 ** Math.floor(Math.log10(raw));
    const step = ([1, 2, 2.5, 5, 10].find(k => k * unit >= raw) ?? 10) * unit;
    const lo = min - gap * (max === min ? .6 : .12);
    const hi = max + gap * (max === min ? .6 : .12);
    const ticks: number[] = [];
    for (let i = Math.ceil(lo / step); i <= Math.floor(hi / step) && ticks.length < 10; i++) ticks.push(i * step);
    const left = Math.max(37, ...ticks.map(v => axis(v).length * 6.8 + 14));
    return {count, ticks, lo, hi, left};
  }, [lines, h, zero, axis]);
  const right = w - 20;
  const base = h - 26;
  const x = (i: number) => left + (right - left) * i / Math.max(1, count - 1);
  const y = (v: number) => 10 + (base - 10) * (hi - v) / (hi - lo);
  const divisions = Math.max(1, Math.min(count - 1, 6, Math.floor((right - left) / 80)));
  const focus = index == null || !count ? null : Math.max(0, Math.min(count - 1, index));
  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape") return setIndex(null);
    const to = e.key === "Home" ? 0 : e.key === "End" ? count - 1
      : e.key === "ArrowLeft" ? (focus ?? count - 1) - 1 : e.key === "ArrowRight" ? (focus ?? -1) + 1 : null;
    if (to != null) { e.preventDefault(); setIndex(Math.min(count - 1, Math.max(0, to))); }
  }
  const selected = focus == null ? null : lines.map(s => ({...s, value: s.values[focus]}));
  return (
    <div className={`series-plot ${className}`} ref={host} aria-label={label} tabIndex={count > 1 ? 0 : -1}
      role="group" onKeyDown={keydown} onBlur={() => setIndex(null)}
      onPointerLeave={() => setIndex(null)} onPointerMove={e => {
        if (count < 2) return;
        const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
        setIndex(Math.round((px - left) * (count - 1) / Math.max(1, right - left)));
      }}>
      {count < 2 ? <span className="plot-empty">—</span> :
      <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {ticks.map(t => <g key={t}>
          <line x1={left} y1={y(t)} x2={right} y2={y(t)} stroke={t === 0 ? "#39465d" : "#152031"}/>
          <text x={left - 9} y={y(t) + 3.5} textAnchor="end">{axis(t)}</text>
        </g>)}
        {Array.from({length: divisions + 1}, (_, n) => {
          const i = Math.round((count - 1) * n / divisions);
          return <text key={n} textAnchor={!n ? "start" : n === divisions ? "end" : "middle"} x={x(i)} y={h-7}>{tick(i)}</text>;
        })}
        {lines.map(({values, color, label: name, dashed}, k) => {
          let path = "";
          let last = -1;
          values.forEach((v, i) => {
            if (v == null || !Number.isFinite(v)) return;
            path += `${last >= 0 && last === i-1 ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
            last = i;
          });
          if (last < 0) return null;
          const fill = lines.length === 1 && values.every(v => v != null && Number.isFinite(v));
          return <g key={name}>
            {fill && <>
              <defs><linearGradient id={`fade-${id}-${k}`} x2="0%" y2="100%">
                <stop stopColor={color} stopOpacity=".19"/><stop offset="1" stopColor={color} stopOpacity=".01"/>
              </linearGradient></defs>
              <path d={`${path}L${x(last)} ${base} L${left} ${base} Z`} fill={`url(#fade-${id}-${k})`}/>
            </>}
            <path d={path} stroke={color} fill="none" strokeWidth={lines.length === 1 ? 1.85 : 1.5}
              strokeLinejoin="round" strokeLinecap="round" strokeDasharray={dashed ? "4 4" : undefined}/>
            {values.map((v, i) => v != null && Number.isFinite(v) && (i === last || i === focus || (values[i-1] == null && values[i+1] == null))
              ? <circle key={i} cx={x(i)} cy={y(v)} r={i === focus ? 4 : 3} fill={color} stroke="#07101e" strokeWidth="1.4"/> : null)}
          </g>;
        })}
        {focus != null && <line x1={x(focus)} x2={x(focus)} y1="9" y2={base} stroke="#aec5e4" strokeDasharray="3 3" opacity=".55" />}
      </svg>}
      {focus != null && selected && <div className="plot-tooltip" aria-live="polite"
        style={x(focus) > w * .55 ? {right: w - x(focus) + 9} : {left: x(focus) + 9}}>
        <b>{tick(focus)}</b>
        {selected.map(s => <div key={s.label}><span style={{color:s.color}}>{s.label}</span><span>{s.value == null ? "—" : format(s.value)}</span></div>)}
      </div>}
    </div>
  );
}
