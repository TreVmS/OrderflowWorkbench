"use client";

import { useLayoutEffect, useId, useMemo, useRef, useState } from "react";
import { niceTicks } from "@/lib/options/format";

export type Series = {
  id: string;
  label: string;
  color: string;
  points: [number, number][];
  width?: number;
  dash?: string;
  area?: boolean;
  /** Draw on a separate right-hand scale. */
  right?: boolean;
  dots?: boolean;
};

export type Band = { color: string; upper: [number, number][]; lower: [number, number][] };

type Props = {
  series: Series[];
  bands?: Band[];
  markers?: { x: number; color: string; label?: string; dash?: string }[];
  xFormat: (v: number) => string;
  yFormat: (v: number) => string;
  rightFormat?: (v: number) => string;
  zeroLine?: boolean;
  /** Fill above zero with this colour and below with `negFill`. */
  signFill?: { pos: string; neg: string };
  /** "sqrt" spreads out short maturities on a days axis. */
  xScale?: "linear" | "sqrt";
  xTicks?: number[];
  /** For a discrete grid, keep the crosshair on one strike and break at missing observations. */
  domain?: number[];
  /** Regular series only. Never connect points across a missed reporting period. */
  interval?: number;
  label?: string;
  missingLabel?: string;
  tooltipXFormat?: (v:number)=>string;
  tooltipFormat?: (v:number)=>string;
  className?: string;
};

const PAD = { l: 51, r: 14, t: 11, b: 23 };
type Point = [number,number];

function separate(points: Point[], order: Map<number,number> | null, interval?: number) {
  if (!points.length) return [];
  if (!order && !interval) return [points];
  const paths: Point[][] = [];
  for (const p of points) {
    const last = paths.at(-1)?.at(-1);
    if (!last || (order && order.get(p[0]) !== (order.get(last[0]) ?? -2) + 1)
      || (interval && p[0]-last[0] > interval)) paths.push([]);
    paths[paths.length-1].push(p);
  }
  return paths;
}

export default function LineChart({
  series,
  bands = [],
  markers = [],
  xFormat,
  yFormat,
  rightFormat,
  zeroLine,
  signFill,
  xScale = "linear",
  xTicks,
  domain,
  interval,
  label,
  missingLabel,
  tooltipXFormat,
  tooltipFormat,
  className,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const clipId = `lc${useId().replace(/:/g, "")}`;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hx, setHx] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize(s=>s.w===r.width && s.h===r.height ? s : { w:r.width, h:r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hasRight = series.some((s) => s.right && s.points.length);
  const pad = { ...PAD, r: hasRight ? 48 : domain ? 30 : PAD.r };
  const order = useMemo(()=>domain ? new Map(domain.map((x,i)=>[x,i])) : null,[domain]);
  const stops = useMemo(() => [...new Set(domain?.length ? domain : series.flatMap(s=>s.points.map(p=>p[0])))].sort((a,b)=>a-b), [domain,series]);
  const geo = useMemo(() => {
    const all = series.flatMap((s) => s.points);
    if (!all.length || size.w < pad.l+pad.r+10 || size.h < pad.t+pad.b+10) return null;
    const bandPts = bands.flatMap((b) => [...b.upper, ...b.lower]);
    const xs = [...all, ...bandPts].map((p) => p[0]);
    if (domain?.length) xs.push(...domain);
    const tx = (x: number) => (xScale === "sqrt" ? Math.sqrt(Math.max(0, x)) : x);
    const ux = (v: number) => (xScale === "sqrt" ? v * v : v);
    const x0 = tx(Math.min(...xs));
    const x1 = tx(Math.max(...xs));
    const range = (pts: [number, number][]) => {
      const ys = pts.map((p) => p[1]);
      let lo = Math.min(...ys);
      let hi = Math.max(...ys);
      if (zeroLine) {
        lo = Math.min(lo, 0);
        hi = Math.max(hi, 0);
      }
      const padY = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1;
      return [lo - padY, hi + padY] as const;
    };
    const leftPts = [...series.filter((s) => !s.right).flatMap((s) => s.points), ...bandPts];
    const rightPts = series.filter((s) => s.right).flatMap((s) => s.points);
    const left = range(leftPts.length ? leftPts : rightPts);
    const right = rightPts.length ? range(rightPts) : left;
    const W = size.w - pad.l - pad.r;
    const H = size.h - pad.t - pad.b;
    const sx = (x: number) => pad.l + (x1 === x0 ? .5 : (tx(x) - x0) / (x1 - x0)) * W;
    const sy = (y: number, r = false) => {
      const [lo, hi] = r ? right : left;
      return pad.t + (1 - (y - lo) / (hi - lo || 1)) * H;
    };
    const inView = (x: number) => tx(x) >= x0 - 1e-9 && tx(x) <= x1 + 1e-9;
    return { x0, x1, ux, inView, left, right, sx, sy, W, H, hasLeft:leftPts.length>0 };
  }, [series, bands, size, zeroLine, pad.l, pad.r, pad.t, pad.b, xScale, domain]);

  const hover = useMemo(() => {
    if (hx == null || !geo || !stops.length) return null;
    const x = stops.reduce((a,b)=>Math.abs(geo.sx(a)-geo.sx(hx))<=Math.abs(geo.sx(b)-geo.sx(hx)) ? a : b);
    const gap = interval && Math.abs(hx-x)>interval/2;
    return { x:gap ? hx : x, rows: series.map(s=>({s,p:gap ? null : s.points.find(p=>p[0]===x) ?? null})) };
  }, [hx, geo, series, stops, interval]);

  // Anchor labels to real grid positions. Keep room for both endpoints.
  const ticks = useMemo(() => {
    if (!geo) return [];
    const {sx,ux,x0,x1,inView,W} = geo;
    const count = Math.max(2,Math.floor(W/78));
    const choices = xTicks?.filter(inView) ?? (domain?.length ?
      Array.from({length:count+1},(_,i)=>domain[Math.round(i*(domain.length-1)/count)]) :
      niceTicks(ux(x0),ux(x1),count));
    const list = [...new Set(choices.length ? choices : [ux(x0),ux(x1)])].sort((a,b)=>a-b);
    const kept: {v:number; x:number; text:string; half:number}[] = [];
    for (const v of [list[0],list[list.length-1],...list.slice(1,-1)]) {
      const text=xFormat(v), half=Math.max(8,text.length*3.4);
      const x=Math.max(half+4,Math.min(size.w-half-4,sx(v)));
      if (text && !kept.some(k=>k.text===text || Math.abs(k.x-x)<k.half+half+10)) kept.push({v,x,text,half});
    }
    return kept;
  },[geo,size.w,domain,xFormat,xTicks]);

  const path = (pts: Point[], right = false) =>
    geo ? pts.map((p,i)=>(i ? "L":"M")+geo.sx(p[0]).toFixed(1)+","+geo.sy(p[1],right).toFixed(1)).join("") : "";

  return (
    <div
      ref={ref}
      role="group" aria-label={label ?? series.map(s=>s.label).join(", ")}
      tabIndex={geo && stops.length ? 0 : undefined}
      onBlur={()=>setHx(null)}
      onKeyDown={e=>{
        if (!stops.length) return;
        if (e.key==="Escape") {setHx(null);return;}
        const i = hover ? stops.indexOf(hover.x) : -1;
        const at = e.key==="Home" ? 0 : e.key==="End" ? stops.length-1 :
          e.key==="ArrowLeft" ? (i<0 ? stops.length-1 : Math.max(0,i-1)) :
          e.key==="ArrowRight" ? Math.min(stops.length-1,i+1) : null;
        if (at!==null) {e.preventDefault();setHx(stops[at]);}
      }}
      className={`relative min-h-0 ${className ?? ""}`}
      onPointerMove={(e) => {
        if (!geo) return;
        const r = e.currentTarget.getBoundingClientRect();
        const x = Math.min(pad.l+geo.W,Math.max(pad.l,e.clientX-r.left));
        setHx(geo.ux(geo.x0 + ((x - pad.l) / geo.W) * (geo.x1 - geo.x0)));
      }}
      onPointerLeave={() => setHx(null)}
    >
      {geo && (
        <svg aria-hidden="true" width={size.w} height={size.h} className="absolute inset-0 font-mono text-ui-xs">
          <defs>
            {signFill && (
              <>
                <clipPath id={`${clipId}-pos`}>
                  <rect x={pad.l} y={pad.t} width={geo.W} height={Math.max(0, geo.sy(0) - pad.t)} />
                </clipPath>
                <clipPath id={`${clipId}-neg`}>
                  <rect x={pad.l} y={geo.sy(0)} width={geo.W} height={Math.max(0, pad.t + geo.H - geo.sy(0))} />
                </clipPath>
              </>
            )}
          </defs>
          {geo.hasLeft && niceTicks(geo.left[0], geo.left[1], 4).map((v) => (
            <g key={`l${v}`}>
              <line x1={pad.l} x2={size.w - pad.r} y1={geo.sy(v)} y2={geo.sy(v)} stroke="rgba(255,255,255,0.05)" />
              <text x={pad.l - 6} y={geo.sy(v)} textAnchor="end" dominantBaseline="middle" fill="#a3b4ce">
                {yFormat(v)}
              </text>
            </g>
          ))}
          {hasRight &&
            niceTicks(geo.right[0], geo.right[1], 4).map((v) => (
              <text key={`r${v}`} x={size.w - pad.r + 6} y={geo.sy(v, true)} dominantBaseline="middle" fill="rgba(255,176,32,0.75)">
                {(rightFormat ?? yFormat)(v)}
              </text>
            ))}
          {ticks.map(({v,x,text}) => (
            <text key={v} x={x} y={size.h - 6} textAnchor="middle" fill="#a3b4ce">{text}</text>
          ))}
          {zeroLine && <line x1={pad.l} x2={size.w - pad.r} y1={geo.sy(0)} y2={geo.sy(0)} stroke="rgba(255,255,255,0.2)" />}
          {bands.map((b, i) => (
            <path
              key={i}
              d={`${path(b.upper)}${[...b.lower].reverse().map((p) => `L${geo.sx(p[0]).toFixed(1)},${geo.sy(p[1]).toFixed(1)}`).join("")}Z`}
              fill={b.color}
            />
          ))}
          {series.map((s) => {
            if (!s.points.length) return null;
            const d = path(s.points, s.right);
            const first = s.points[0];
            const last = s.points[s.points.length - 1];
            const base = geo.sy(zeroLine ? 0 : (s.right ? geo.right : geo.left)[0], s.right);
            const area = `${d}L${geo.sx(last[0]).toFixed(1)},${base}L${geo.sx(first[0]).toFixed(1)},${base}Z`;
            return (
              <g key={s.id}>
                {signFill ? (
                  <>
                    <path d={area} fill={signFill.neg} clipPath={`url(#${clipId}-neg)`} />
                    <path d={area} fill={signFill.pos} clipPath={`url(#${clipId}-pos)`} />
                  </>
                ) : (
                  s.area && <path d={area} fill={s.color} opacity={0.12} />
                )}
                <path d={d} fill="none" stroke={s.color} strokeWidth={s.width ?? 1.5} strokeDasharray={s.dash} strokeLinejoin="round" />
                {s.dots && s.points.map((p) => <circle key={p[0]} cx={geo.sx(p[0])} cy={geo.sy(p[1], s.right)} r={2.2} fill={s.color} />)}
              </g>
            );
          })}
          {markers.map((m, i) =>
            geo.inView(m.x) ? (
              <g key={i}>
                <line x1={geo.sx(m.x)} x2={geo.sx(m.x)} y1={pad.t} y2={size.h - pad.b} stroke={m.color} strokeDasharray={m.dash} />
                {m.label && (
                  <text x={geo.sx(m.x) + 4} y={pad.t + 8} fill={m.color} fontWeight={600}>
                    {m.label}
                  </text>
                )}
              </g>
            ) : null,
          )}
          {hover && (
            <line x1={geo.sx(hover.x)} x2={geo.sx(hover.x)} y1={pad.t} y2={size.h - pad.b} stroke="rgba(255,255,255,0.25)" />
          )}
          {hover?.rows.map(({ s, p }) => (p ? <circle key={s.id} cx={geo.sx(p[0])} cy={geo.sy(p[1], s.right)} r={3} fill={s.color} stroke="#000" /> : null))}
        </svg>
      )}
      {hover && geo && (
        <div
          className="pointer-events-none absolute z-10 rounded border border-graphite-light bg-[#07090d]/95 px-2 py-1 font-mono text-ui-xs shadow-lg"
          style={{ left: Math.min(geo.sx(hover.x) + 10, size.w - 150), top: 6 }}
        >
          <div className="text-whiteout">{xFormat(hover.x)}</div>
          {hover.rows.map(({ s, p }) =>
            p ? (
              <div key={s.id} className="flex justify-between gap-3">
                <span style={{ color: s.color }}>{s.label}</span>
                <span className="tabular-nums text-cloud">{(tooltipFormat ?? (s.right ? (rightFormat ?? yFormat) : yFormat))(p[1])}</span>
              </div>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}
