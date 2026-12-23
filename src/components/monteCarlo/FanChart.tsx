"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import TerminalOutcomeDistribution from "@/components/monteCarlo/TerminalOutcomeDistribution";
import type { MonteCarloDataset, MonteCarloResult } from "@/lib/monteCarlo";
import { fanPriceRange } from "@/lib/monteCarloFanEvidence";
import { fitCanvas, MONO, niceTicks } from "@/lib/options/format";

type Props = { dataset: Pick<MonteCarloDataset,"symbol">&{points:Pick<MonteCarloDataset["points"][number],"close">[]}; result: Pick<MonteCarloResult,"paths"|"bands"|"terminalValues">&{terminal:Pick<MonteCarloResult["terminal"],"p50">}; ru?: boolean; history?: number; className?: string };

const BLUE = "38,119,254";
const PAD = { l: 12, r: 70, t: 14, b: 24 };

function fmt(v: number): string {
  if (v >= 1000) return v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (v >= 1) return v.toFixed(2);
  return v.toPrecision(4);
}

/** Time paths together; ending prices get their own axis and explicit tail counts. */
export default function FanChart({ dataset, result, ru = false, history = 96, className }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<number | null>(null);
  const geoRef = useRef<{ x0: number; step: number; right: number } | null>(null);
  const closes = useMemo(() => dataset.points.slice(-history).map((p) => p.close), [dataset.points, history]);
  const range = useMemo(() => fanPriceRange(closes, result.bands.p05, result.bands.p95), [closes, result.bands.p05, result.bands.p95]);
  const hasRange = range !== null;
  const H = result.bands.p50.length - 1;

  useEffect(() => {
    if (!hasRange) return;
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasRange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !range || !closes.length || H < 0 || size.w < PAD.l + PAD.r + 10 || size.h < 40) {
      geoRef.current = null;
      return;
    }
    const ctx = fitCanvas(canvas, size.w, size.h);
    if (!ctx) return;
    const { w, h } = size;
    ctx.clearRect(0, 0, w, h);
    const nHist = closes.length;
    const plotR = w - PAD.r;
    const total = nHist - 1 + H;
    const step = (plotR - PAD.l) / Math.max(1, total);
    const x0 = PAD.l;
    const xAt = (i: number) => x0 + i * step;
    const now = nHist - 1;
    geoRef.current = { x0, step, right: plotR };

    const { min: lo, max: hi } = range;
    const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (h - PAD.t - PAD.b);

    ctx.font = `10px ${MONO}`;
    for (const v of niceTicks(lo, hi, 6)) {
      ctx.strokeStyle = "rgba(255,255,255,0.05)";
      ctx.beginPath();
      ctx.moveTo(PAD.l, y(v));
      ctx.lineTo(w - PAD.r, y(v));
      ctx.stroke();
      ctx.fillStyle = "#797d86";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(fmt(v), w - PAD.r + 8, y(v));
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.l, PAD.t, plotR - PAD.l, h - PAD.t - PAD.b);
    ctx.clip();

    // Forward region shading
    ctx.fillStyle = "rgba(255,255,255,0.018)";
    ctx.fillRect(xAt(now), PAD.t, plotR - xAt(now), h - PAD.t - PAD.b);

    const band = (upper: number[], lower: number[], fill: string) => {
      ctx.beginPath();
      upper.forEach((v, i) => (i ? ctx.lineTo(xAt(now + i), y(v)) : ctx.moveTo(xAt(now + i), y(v))));
      for (let i = lower.length - 1; i >= 0; i--) ctx.lineTo(xAt(now + i), y(lower[i]));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    band(result.bands.p95, result.bands.p05, `rgba(${BLUE},0.12)`);
    band(result.bands.p75, result.bands.p25, `rgba(${BLUE},0.22)`);

    ctx.lineWidth = 0.7;
    for (const p of result.paths.slice(0, 80)) {
      const up = p[p.length - 1] >= p[0];
      ctx.strokeStyle = up ? "rgba(127,176,255,0.10)" : "rgba(255,138,151,0.10)";
      ctx.beginPath();
      p.forEach((v, i) => (i ? ctx.lineTo(xAt(now + i), y(v)) : ctx.moveTo(xAt(now + i), y(v))));
      ctx.stroke();
    }

    const line = (vals: number[], color: string, width: number, dash: number[] = []) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      vals.forEach((v, i) => (i ? ctx.lineTo(xAt(now + i), y(v)) : ctx.moveTo(xAt(now + i), y(v))));
      ctx.stroke();
      ctx.setLineDash([]);
    };
    line(result.bands.p95, "#759fff", 1.1);
    line(result.bands.p05, "#e56e89", 1.1);
    line(result.bands.p50, "#f5f4f9", 1.8);

    // History
    ctx.strokeStyle = "#c9cbcf";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    closes.forEach((v, i) => (i ? ctx.lineTo(xAt(i), y(v)) : ctx.moveTo(xAt(i), y(v))));
    ctx.stroke();
    ctx.restore();

    const start = closes[closes.length - 1];
    ctx.save();
    ctx.shadowColor = "#5697ff";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#eff8ff";
    ctx.beginPath();
    ctx.arc(xAt(now), y(start), 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(151,192,254,0.55)";
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(PAD.l, y(start));
    ctx.lineTo(w - PAD.r, y(start));
    ctx.moveTo(xAt(now), PAD.t);
    ctx.lineTo(xAt(now), h - PAD.b);
    ctx.stroke();
    ctx.setLineDash([]);

    // X labels: bars relative to now
    ctx.fillStyle = "#797d86";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const every = Math.max(1, Math.ceil(70 / step));
    for (let i = 0; i <= total; i += every) {
      const rel = i - now;
      ctx.fillText(rel === 0 ? "now" : `${rel > 0 ? "+" : ""}${rel}`, xAt(i), h - PAD.b + 6);
    }

    if (hover != null && hover >= 0 && hover <= total) {
      ctx.strokeStyle = "rgba(255,255,255,0.3)";
      ctx.beginPath();
      ctx.moveTo(xAt(hover), PAD.t);
      ctx.lineTo(xAt(hover), h - PAD.b);
      ctx.stroke();
    }
  }, [size, closes, result, range, H, hover]);

  const g = geoRef.current;
  const now = closes.length - 1;
  const fi = hover != null ? hover - now : null;
  const tip =
    hover != null && g
      ? fi != null && fi >= 0 && fi <= H
        ? {
            label: `+${fi} bars`,
            rows: [
              ["P95", result.bands.p95[fi]],
              ["P75", result.bands.p75[fi]],
              ["P50", result.bands.p50[fi]],
              ["P25", result.bands.p25[fi]],
              ["P5", result.bands.p05[fi]],
            ] as [string, number][],
          }
        : hover >= 0 && hover < closes.length
          ? { label: `${hover - now} bars`, rows: [["Close", closes[hover]]] as [string, number][] }
          : null
      : null;

  if (!range) return <p className="px-3 py-2 text-[12px] text-neon-ash">{ru ? "Нет корректного диапазона цен для графика." : "No usable price range for the chart."}</p>;

  return <div className={`flex min-w-0 flex-col ${className ?? ""}`}>
    <div ref={wrapRef} className="relative min-h-[285px] flex-1 lg:min-h-[325px]" data-mc-fan-plot
      onMouseMove={(e) => {
        const geo = geoRef.current;
        if (!geo) return;
        const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
        setHover(x >= geo.x0 && x <= geo.right ? Math.round((x - geo.x0) / geo.step) : null);
      }}
      onMouseLeave={() => setHover(null)}>
      <canvas ref={canvasRef} className="absolute inset-0" role="img" aria-label={ru ? "Исторические цены и полосы симуляции" : "Historical prices and simulation bands"} />
      {tip && g && hover != null && (
        <div
          className="pointer-events-none absolute top-3 z-10 w-36 rounded-md border border-graphite-light bg-[#07090d]/95 px-2.5 py-1.5 font-mono text-ui-xs shadow-lg"
          style={{ left: Math.max(4, Math.min(g.x0 + hover * g.step + 12, size.w - 152)) }}
        >
          <div className="mb-0.5 text-whiteout">{tip.label}</div>
          {tip.rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <span className="text-neon-ash">{k}</span>
              <span className="tabular-nums text-cloud">{fmt(v)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
    <TerminalOutcomeDistribution values={result.terminalValues} range={range} median={result.terminal.p50} symbol={dataset.symbol} ru={ru} />
  </div>;
}
