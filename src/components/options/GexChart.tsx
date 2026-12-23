"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { StrikeExposure } from "@/lib/options/analytics";
import { compactUsd, fitCanvas, fmtStrike, fmtUsdSigned, MONO, niceTicks, OPT } from "@/lib/options/format";
import { fmtQty } from "@/lib/orderflow/format";
import { useT } from "@/i18n/LocaleProvider";

export type GexMode = "net" | "split";
export type GexOrientation = "horizontal" | "upright";

type Props = {
  strikes: StrikeExposure[];
  spot: number;
  zeroGamma: number | null;
  callWall: number | null;
  putWall: number | null;
  mode: GexMode;
  cumulative: boolean;
  orientation: GexOrientation;
  className?: string;
};

type Geo = {
  n: number;
  horizontal: boolean;
  /** Strike index (fractional) → pixel along the strike axis. */
  axis: (i: number) => number;
  /** Value → pixel along the value axis. */
  val: (v: number) => number;
  cum: (v: number) => number;
  band: number;
  box: { l: number; t: number; r: number; b: number };
};

function posOfPrice(strikes: StrikeExposure[], p: number): number | null {
  const n = strikes.length;
  if (!n || p < strikes[0].strike || p > strikes[n - 1].strike) return null;
  for (let i = 1; i < n; i++) {
    const a = strikes[i - 1].strike;
    const b = strikes[i].strike;
    if (p <= b) return i - 1 + (p - a) / (b - a || 1);
  }
  return n - 1;
}

export default function GexChart({ strikes, spot, zeroGamma, callWall, putWall, mode, cumulative, orientation, className }: Props) {
  const t = useT();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const geoRef = useRef<Geo | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = wrapRef.current;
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

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.w < 10 || size.h < 10) return;
    const ctx = fitCanvas(canvas, size.w, size.h);
    if (!ctx) return;
    const { w, h } = size;
    ctx.clearRect(0, 0, w, h);
    const n = strikes.length;
    if (!n) {
      geoRef.current = null;
      return;
    }
    const horizontal = orientation === "horizontal";
    const box = horizontal
      ? { l: 58, t: 44, r: w - (cumulative ? 58 : 14), b: h - 26 }
      : { l: 70, t: 26, r: w - 16, b: h - 22 };

    let maxAbs = 0;
    const cumVals: number[] = [];
    let run = 0;
    for (const s of strikes) {
      maxAbs = Math.max(maxAbs, mode === "net" ? Math.abs(s.netGex) : Math.max(s.callGex, -s.putGex));
      run += s.netGex;
      cumVals.push(run);
    }
    const cumAbs = Math.max(...cumVals.map(Math.abs), 1);
    maxAbs = maxAbs || 1;

    const along0 = horizontal ? box.l : box.b;
    const along1 = horizontal ? box.r : box.t;
    const band = Math.abs(along1 - along0) / n;
    const axis = (i: number) => along0 + (along1 - along0) * ((i + 0.5) / n);
    const valMid = horizontal ? (box.t + box.b) / 2 : (box.l + box.r) / 2;
    const valHalf = horizontal ? (box.b - box.t) / 2 : (box.r - box.l) / 2;
    const val = (v: number) => (horizontal ? valMid - (v / maxAbs) * valHalf : valMid + (v / maxAbs) * valHalf);
    const cum = (v: number) => (horizontal ? valMid - (v / cumAbs) * valHalf : valMid + (v / cumAbs) * valHalf);
    geoRef.current = { n, horizontal, axis, val, cum, band, box };

    const rect = (i: number, v0: number, v1: number, fill: string) => {
      const a = axis(i);
      const bw = Math.max(1, band * 0.72);
      const p0 = val(v0);
      const p1 = val(v1);
      ctx.fillStyle = fill;
      if (horizontal) ctx.fillRect(a - bw / 2, Math.min(p0, p1), bw, Math.max(1, Math.abs(p1 - p0)));
      else ctx.fillRect(Math.min(p0, p1), a - bw / 2, Math.max(1, Math.abs(p1 - p0)), bw);
    };
    const line = (a0: number, b0: number, a1: number, b1: number) => {
      ctx.beginPath();
      if (horizontal) {
        ctx.moveTo(a0, b0);
        ctx.lineTo(a1, b1);
      } else {
        ctx.moveTo(b0, a0);
        ctx.lineTo(b1, a1);
      }
      ctx.stroke();
    };

    // Value grid
    ctx.font = `10px ${MONO}`;
    ctx.lineWidth = 1;
    const ticks = niceTicks(-maxAbs, maxAbs, 4);
    for (const v of ticks) {
      const p = val(v);
      ctx.strokeStyle = v === 0 ? "rgba(255,255,255,0.18)" : OPT.grid;
      if (horizontal) line(box.l, p, box.r, p);
      else {
        ctx.beginPath();
        ctx.moveTo(p, box.t);
        ctx.lineTo(p, box.b);
        ctx.stroke();
      }
      ctx.fillStyle = OPT.muted;
      if (horizontal) {
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(compactUsd(v), box.l - 8, p);
      } else {
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(compactUsd(v), p, box.t - 6);
      }
    }

    // Strike labels
    const every = Math.max(1, Math.ceil((horizontal ? 64 : 16) / band));
    ctx.fillStyle = OPT.muted;
    for (let i = 0; i < n; i += every) {
      const a = axis(i);
      const label = fmtStrike(strikes[i].strike);
      if (horizontal) {
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(label, a, box.b + 8);
      } else {
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(label, box.l - 8, a);
      }
    }

    // Bars
    for (let i = 0; i < n; i++) {
      const s = strikes[i];
      const hot = hover?.i === i;
      if (mode === "net") {
        const pos = s.netGex >= 0;
        const k = Math.min(1, Math.abs(s.netGex) / maxAbs);
        const alpha = hot ? 1 : 0.35 + 0.6 * Math.sqrt(k);
        rect(i, 0, s.netGex, `rgba(${pos ? OPT.callRgb : OPT.putRgb},${alpha})`);
      } else {
        rect(i, 0, s.callGex, `rgba(${OPT.callRgb},${hot ? 1 : 0.8})`);
        rect(i, 0, s.putGex, `rgba(${OPT.putRgb},${hot ? 1 : 0.8})`);
        const net = val(s.netGex);
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        const a = axis(i);
        const bw = Math.max(1, band * 0.72);
        if (horizontal) ctx.fillRect(a - bw / 2, net - 0.75, bw, 1.5);
        else ctx.fillRect(net - 0.75, a - bw / 2, 1.5, bw);
      }
    }

    // Cumulative curve
    if (cumulative) {
      ctx.strokeStyle = OPT.zero;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a = axis(i);
        const b = cum(cumVals[i]);
        const [x, y] = horizontal ? [a, b] : [b, a];
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      if (horizontal) {
        ctx.fillStyle = "rgba(255,176,32,0.8)";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        for (const v of niceTicks(-cumAbs, cumAbs, 4)) ctx.fillText(compactUsd(v), box.r + 8, cum(v));
      }
      ctx.lineWidth = 1;
    }

    // Level markers; labels that would collide go to the next lane.
    const levels = [
      { price: putWall, color: OPT.putText, label: `PUT W ${fmtStrike(putWall ?? 0)}`, dash: [4, 3] },
      { price: callWall, color: OPT.callText, label: `CALL W ${fmtStrike(callWall ?? 0)}`, dash: [4, 3] },
      { price: zeroGamma, color: OPT.zero, label: `ZERO γ ${fmtStrike(zeroGamma ?? 0)}`, dash: [2, 3] },
      { price: spot > 0 ? spot : null, color: OPT.spot, label: `F ${fmtStrike(spot)}`, dash: [] },
    ]
      .map((m) => ({ ...m, pos: m.price == null ? null : posOfPrice(strikes, m.price) }))
      .filter((m): m is typeof m & { pos: number } => m.pos != null)
      .map((m) => ({ ...m, a: axis(m.pos) }))
      .sort((x, y) => x.a - y.a);
    ctx.font = `600 9.5px ${MONO}`;
    const laneEnds: number[] = [];
    for (const m of levels) {
      ctx.strokeStyle = m.color;
      ctx.setLineDash(m.dash);
      ctx.lineWidth = 1;
      if (horizontal) line(m.a, box.t, m.a, box.b);
      else line(m.a, box.l, m.a, box.r);
      ctx.setLineDash([]);
      const extent = horizontal ? ctx.measureText(m.label).width + 10 : 13;
      const lo = m.a - extent / 2;
      let lane = laneEnds.findIndex((end) => end < lo);
      if (lane < 0) {
        lane = laneEnds.length;
        laneEnds.push(0);
      }
      laneEnds[lane] = m.a + extent / 2;
      ctx.fillStyle = m.color;
      if (horizontal) {
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(m.label, m.a, box.t - 4 - lane * 12);
      } else {
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText(m.label, box.r - 2 - lane * 110, m.a - 3);
      }
    }
    ctx.font = `10px ${MONO}`;

    if (hover) {
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      const a = axis(hover.i);
      if (horizontal) ctx.fillRect(a - band / 2, box.t, band, box.b - box.t);
      else ctx.fillRect(box.l, a - band / 2, box.r - box.l, band);
    }
  }, [strikes, spot, zeroGamma, callWall, putWall, mode, cumulative, orientation, size, hover]);

  const onMove = (e: React.MouseEvent) => {
    const g = geoRef.current;
    const el = wrapRef.current;
    if (!g || !el) return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const along = g.horizontal ? x : y;
    const a0 = g.axis(-0.5);
    const i = Math.floor((along - a0) / (g.horizontal ? g.band : -g.band));
    if (i < 0 || i >= g.n) {
      setHover(null);
      return;
    }
    setHover((h) => (h && h.i === i && Math.abs(h.x - x) < 2 && Math.abs(h.y - y) < 2 ? h : { i, x, y }));
  };

  const hs = hover ? strikes[hover.i] : null;
  return (
    <div ref={wrapRef} className={`relative min-h-0 ${className ?? ""}`} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <canvas ref={canvasRef} className="absolute inset-0" />
      {hs && hover && (
        <div
          className="pointer-events-none absolute z-10 min-w-[180px] rounded-md border border-graphite-light bg-[#07090d]/95 px-2.5 py-2 font-mono text-ui-xs shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur"
          style={{
            left: Math.min(hover.x + 14, size.w - 196),
            top: Math.max(4, Math.min(hover.y + 14, size.h - 110)),
          }}
        >
          <div className="mb-1 text-[11.5px] text-whiteout">{fmtStrike(hs.strike)}</div>
          <Row label={t("op.gex.netLbl")} value={fmtUsdSigned(hs.netGex)} tone={hs.netGex >= 0 ? "text-of-buy-text" : "text-of-sell-text"} />
          <Row label={t("op.gex.call")} value={fmtUsdSigned(hs.callGex)} tone="text-of-buy-text" />
          <Row label={t("op.gex.put")} value={fmtUsdSigned(hs.putGex)} tone="text-of-sell-text" />
          <Row label={t("op.gex.oi")} value={`${fmtQty(hs.callOi)} / ${fmtQty(hs.putOi)}`} tone="text-cloud" />
        </div>
      )}
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="flex items-center justify-between gap-4 leading-[1.6]">
      <span className="text-neon-ash">{label}</span>
      <span className={`tabular-nums ${tone}`}>{value}</span>
    </div>
  );
}
