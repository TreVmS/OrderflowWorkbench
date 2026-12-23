"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LiquidationMap, MapMode } from "@/lib/liquidations/map";
import { printsByBin, PRINT_COLORS, type Print } from "@/lib/liquidations/prints";

type PriceWindow = { low: number; high: number };
type Drag = { kind: "pan" | "width" | "height" | "left" | "right" | "brush"; x: number; y: number; low: number; high: number; scale: number };
const format = (v: number) => new Intl.NumberFormat("en", { notation: "compact", style: "currency", currency: "USD", maximumFractionDigits: 1 }).format(v);
const priceText = (v: number) => v.toLocaleString("en", { maximumFractionDigits: v < 1 ? 6 : 2 });
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Plot margins. Phones get tighter axes and no reserved band for the floating controls, which sit above the canvas there. */
const geo = () => (window.innerWidth < 768 ? { left: 52, right: 54, top: 34, bottom: 42, narrow: true } : { left: 66, right: 70, top: 34, bottom: 42, narrow: false });

/**
 * Latest model snapshot by price (estimated zones, upper panel) and, in its own lower panel with its own
 * scale, what exchanges reported over the whole window. The two never share bars or an axis.
 */
export default function LiquidationLevelsView({ map, mode, showZones = true, prints = null, ru, selectedPrice, onSelectPrice }: { map: LiquidationMap; mode: MapMode; showZones?: boolean; prints?: Print[] | null; ru: boolean; selectedPrice: number | null; onSelectPrice: (price: number | null) => void }) {
  const wrap = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), brush = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null), brushDrag = useRef<Drag | null>(null);
  const [revision, setRevision] = useState(0), [windowPrice, setWindowPrice] = useState<PriceWindow | null>(null), [heightScale, setHeightScale] = useState(1), [hover, setHover] = useState<number | null>(null);
  const edges = map.price_edges, domain = { low: edges[0], high: edges.at(-1)! }, domainSpan = domain.high - domain.low;
  const initialSpan = Math.min(domainSpan, map.current_price * .2);
  const initial = { low: clamp(map.current_price - initialSpan / 2, domain.low, domain.high - initialSpan), high: clamp(map.current_price - initialSpan / 2, domain.low, domain.high - initialSpan) + initialSpan };
  const view = windowPrice ?? initial;
  const span = view.high - view.low;
  const values = useMemo(() => {
    const [rows, bins] = map.shape, start = (rows - 1) * bins;
    const reported = prints ? printsByBin(map, prints) : null;
    return Array.from({ length: bins }, (_, i) => ({
      price: (edges[i] + edges[i + 1]) / 2,
      long: map.tiles.long[start + i], short: map.tiles.short[start + i],
      realLong: reported?.long[i] ?? 0, realShort: reported?.short[i] ?? 0, realUnknown: reported?.unknown[i] ?? 0,
    }));
  }, [map, edges, prints]);
  const zoomWidth = (factor: number, anchor = (view.low + view.high) / 2) => {
    const next = clamp(span * factor, domainSpan / map.shape[1] * 12, domainSpan);
    const fraction = clamp((anchor - view.low) / span, 0, 1);
    const low = clamp(anchor - fraction * next, domain.low, domain.high - next);
    setWindowPrice({ low, high: low + next });
  };
  const shiftWindow = (delta: number) => {
    const low = clamp(view.low + delta, domain.low, domain.high - span);
    setWindowPrice({ low, high: low + span });
  };
  useEffect(() => { setWindowPrice(null); setHeightScale(1); }, [map.symbol, map.range]);
  useEffect(() => { const stop = () => { drag.current = null; brushDrag.current = null; }; window.addEventListener("pointerup", stop); window.addEventListener("mouseup", stop); window.addEventListener("blur", stop); return () => { window.removeEventListener("pointerup", stop); window.removeEventListener("mouseup", stop); window.removeEventListener("blur", stop); }; }, []);
  useEffect(() => {
    if (selectedPrice == null || selectedPrice >= view.low && selectedPrice <= view.high) return;
    const low = clamp(selectedPrice - span / 2, domain.low, domain.high - span);
    setWindowPrice({ low, high: low + span });
    // A selected target should stay visible when chosen from the side list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPrice]);
  useEffect(() => {
    if (!wrap.current) return;
    const ro = new ResizeObserver(() => setRevision(n => n + 1)); ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const node = wrap.current, c = canvas.current; if (!node || !c) return;
    const width = node.clientWidth, height = node.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (width < 100 || height < 100) return;
    c.width = Math.round(width * dpr); c.height = Math.round(height * dpr);
    const ctx = c.getContext("2d")!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#070b12"; ctx.fillRect(0, 0, width, height);
    const { left, right, top, bottom, narrow } = geo(), pw = width - left - right, fullH = height - top - bottom;
    if (pw < 80 || fullH < 80) return;
    const showPrints = prints != null, gap = showZones && showPrints ? 30 : 0;
    // Upper panel: estimated zones. Lower panel: reported prints. Each has its own scale and title.
    const zoneH = !showZones ? 0 : showPrints ? Math.round((fullH - gap) * .64) : fullH;
    const printTop = top + zoneH + gap, printH = showPrints ? top + fullH - printTop : 0, ph = zoneH;
    const x = (price: number) => left + (price - view.low) / span * pw;
    const selected = values.filter(v => v.price >= view.low && v.price <= view.high);
    const display = (v: typeof values[number]) => ({ long: mode === "short" ? 0 : v.long, short: mode === "long" ? 0 : v.short });
    const peak = Math.max(1, ...selected.map(v => { const d = display(v); return d.long + d.short; }));
    const yMax = peak * 1.16 / heightScale;
    const y = (amount: number) => top + ph - amount / yMax * ph;
    const spot = map.current_price;
    const center = values.findIndex((v, i) => i === values.length - 1 || values[i + 1].price > spot);
    const cumulativeLong = new Float64Array(values.length), cumulativeShort = new Float64Array(values.length);
    for (let i = center; i >= 0; i--) cumulativeLong[i] = (i < center ? cumulativeLong[i + 1] : 0) + display(values[i]).long;
    for (let i = center + 1; i < values.length; i++) cumulativeShort[i] = (i > center + 1 ? cumulativeShort[i - 1] : 0) + display(values[i]).short;
    const maxCum = Math.max(1, ...cumulativeLong, ...cumulativeShort), cumY = (n: number) => top + ph - n / maxCum * ph;
    const binW = Math.max(1.5, Math.min(18, (edges[1] - edges[0]) / span * pw * .76));
    const vLine = (price: number, color: string, dash: number[], label?: string, labelY?: number) => {
      if (price < view.low || price > view.high) return;
      const px = x(price); ctx.strokeStyle = color; ctx.lineWidth = 1.1; ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, top + fullH); ctx.stroke(); ctx.setLineDash([]);
      if (label && labelY != null) { ctx.fillStyle = color; ctx.textAlign = "center"; ctx.fillText(label, px, labelY); }
    };
    ctx.font = "10px ui-monospace,monospace"; ctx.textBaseline = "middle";

    if (showZones) {
      for (let i = 0; i <= 4; i++) {
        const yy = top + i * ph / 4;
        ctx.strokeStyle = "#d5dfed18"; ctx.beginPath(); ctx.moveTo(left, yy + .5); ctx.lineTo(left + pw, yy + .5); ctx.stroke();
        ctx.fillStyle = "#8594a8"; ctx.textAlign = "right"; ctx.fillText(format(yMax * (1 - i / 4)), left - 8, yy);
        ctx.textAlign = "left"; ctx.fillText(format(maxCum * (1 - i / 4)), left + pw + 8, yy);
      }
      ctx.save(); ctx.beginPath(); ctx.rect(left, top, pw, ph); ctx.clip();
      for (const v of selected) {
        const d = display(v), px = x(v.price), barBase = y(0);
        if (d.long > 0) { ctx.fillStyle = "#ee697dbe"; ctx.fillRect(px - binW / 2, y(d.long), Math.max(1, binW / 2 - .5), barBase - y(d.long)); }
        if (d.short > 0) { ctx.fillStyle = "#58b7e6ca"; ctx.fillRect(px, y(d.short), Math.max(1, binW / 2 - .5), barBase - y(d.short)); }
      }
      const line = (start: number, end: number, step: number, data: Float64Array, color: string) => {
        ctx.beginPath(); let begun = false;
        for (let i = start; step > 0 ? i <= end : i >= end; i += step) {
          const px = x(values[i].price); if (px < left - 8 || px > left + pw + 8) continue;
          const yy = cumY(data[i]); if (!begun) { ctx.moveTo(px, yy); begun = true; } else ctx.lineTo(px, yy);
        }
        ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
      };
      if (mode !== "short") line(center, 0, -1, cumulativeLong, "#f1788b");
      if (mode !== "long") line(Math.min(center + 1, values.length - 1), values.length - 1, 1, cumulativeShort, "#67d7cc");
      ctx.restore();
      ctx.fillStyle = "#f9cd65"; ctx.textAlign = "left"; ctx.fillText(`▦ ${narrow ? ru ? "Расчёт" : "Estimate" : ru ? "Расчётные зоны · последний снимок" : "Estimated zones · latest snapshot"}`, left, top - 15);
      ctx.fillStyle = "#7b8b9e"; ctx.textAlign = "right"; ctx.fillText(narrow ? ru ? "Накоплено" : "Cumulative" : ru ? "Накопленная экспозиция" : "Cumulative exposure", left + pw, top - 15);
    }

    if (showPrints) {
      const regPeak = Math.max(0, ...selected.map(v => v.realLong + v.realShort + v.realUnknown));
      const regMax = Math.max(1, regPeak * 1.12 / heightScale), ry = (amount: number) => printTop + printH - amount / regMax * printH;
      ctx.fillStyle = "#0a1520"; ctx.fillRect(left, printTop, pw, printH);
      for (let i = 0; i <= 2; i++) {
        const yy = printTop + i * printH / 2;
        ctx.strokeStyle = "#7fe3ff14"; ctx.beginPath(); ctx.moveTo(left, yy + .5); ctx.lineTo(left + pw, yy + .5); ctx.stroke();
        ctx.fillStyle = "#7fb7c8"; ctx.textAlign = "right"; ctx.fillText(format(regMax * (1 - i / 2)), left - 8, yy);
      }
      ctx.save(); ctx.beginPath(); ctx.rect(left, printTop, pw, printH); ctx.clip();
      for (const v of selected) {
        const px = x(v.price); let base = ry(0);
        // Stacked by side so a bin's total height is the reported notional.
        for (const [amount, color] of [[v.realLong, PRINT_COLORS.long], [v.realUnknown, PRINT_COLORS.unknown], [v.realShort, PRINT_COLORS.short]] as [number, string][]) {
          if (!(amount > 0)) continue; const h = Math.max(1.5, amount / regMax * printH);
          ctx.fillStyle = color; ctx.fillRect(px - binW / 2, base - h, Math.max(1.5, binW), h); base -= h;
        }
      }
      if (regPeak <= 0) { ctx.fillStyle = "#7b8b9e"; ctx.textAlign = "center"; ctx.fillText(ru ? "Нет сообщений в этом диапазоне" : "No reported liquidations in this price range", left + pw / 2, printTop + printH / 2); }
      ctx.restore();
      ctx.fillStyle = "#7fe3ff"; ctx.textAlign = "left"; ctx.fillText(`● ${narrow ? ru ? "События" : "Reported" : ru ? `Ликвидации за ${map.range} · сообщения бирж` : `Reported liquidations over ${map.range} · exchange reports`}`, left, printTop - 11);
    }

    vLine(spot, "#e9c975", [5, 4], priceText(spot), top + 15);
    if (selectedPrice != null) vLine(selectedPrice, "#e3edf7", [3, 4], priceText(selectedPrice), top + fullH - 12);
    if (hover != null && hover >= view.low && hover <= view.high) {
      const px = x(hover); vLine(hover, "#ffffff80", [2, 3]);
      const nearest = values.reduce((a, b) => Math.abs(a.price - hover) < Math.abs(b.price - hover) ? a : b);
      const d = display(nearest), reg = nearest.realLong + nearest.realShort + nearest.realUnknown;
      const parts = [priceText(nearest.price)];
      if (showZones) parts.push(`${ru ? "расчёт" : "est."} L ${format(d.long)} S ${format(d.short)}`);
      if (showPrints) parts.push(`${ru ? "биржи" : "reports"} ${reg > 0 ? `L ${format(nearest.realLong)} S ${format(nearest.realShort)}${nearest.realUnknown ? ` ? ${format(nearest.realUnknown)}` : ""}` : "—"}`);
      const tooltip = parts.join(" · ");
      ctx.font = "11px ui-monospace,monospace"; const tw = Math.min(pw - 10, ctx.measureText(tooltip).width + 20), tx = clamp(px + 12, left + 3, left + pw - tw - 3);
      ctx.fillStyle = "#0b1423ef"; ctx.fillRect(tx, top + 28, tw, 28); ctx.strokeStyle = "#ffffff30"; ctx.strokeRect(tx + .5, top + 28.5, tw - 1, 27); ctx.fillStyle = "#e5eefa"; ctx.textAlign = "left"; ctx.fillText(tooltip, tx + 9, top + 43, tw - 16);
      ctx.font = "10px ui-monospace,monospace";
    }
    ctx.fillStyle = "#9aabc0"; ctx.textAlign = "center";
    const ticks = narrow ? Math.max(2, Math.min(7, Math.floor(pw / 64))) : 7;
    for (let i = 0; i <= ticks; i++) { const p = view.low + span * i / ticks; ctx.fillText(priceText(p), x(p), top + fullH + 18); }
  }, [map, mode, ru, windowPrice, heightScale, hover, revision, values, view.low, view.high, span, selectedPrice, showZones, prints]);

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const g = geo(), kind = x >= r.width - g.right ? "height" : y >= r.height - 42 ? "width" : "pan";
    drag.current = { kind, x, y, low: view.low, high: view.high, scale: heightScale };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current; drag.current = null;
    if (!d || d.kind !== "pan" || Math.hypot(e.clientX - e.currentTarget.getBoundingClientRect().left - d.x, e.clientY - e.currentTarget.getBoundingClientRect().top - d.y) > 4) return;
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left;
    const g = geo();
    if (x < g.left || x > r.width - g.right) return;
    const p = view.low + (x - g.left) / Math.max(1, r.width - g.left - g.right) * span;
    const nearest = values.reduce((a, b) => Math.abs(a.price - p) < Math.abs(b.price - p) ? a : b);
    onSelectPrice(nearest.price);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, g = geo();
    if (drag.current && e.buttons === 0) drag.current = null;
    const d = drag.current;
    e.currentTarget.style.cursor = d?.kind === "height" || !d && x >= r.width - g.right ? "ns-resize" : d?.kind === "width" || !d && y >= r.height - 42 ? "ew-resize" : d ? "grabbing" : "crosshair";
    if (x >= g.left && x < r.width - g.right && y >= g.top && y < r.height - g.bottom) setHover(view.low + (x - g.left) / Math.max(1, r.width - g.left - g.right) * span);
    else setHover(null);
    if (!d || Math.hypot(x - d.x, y - d.y) < 2) return;
    if (d.kind === "height") setHeightScale(clamp(d.scale * Math.exp((y - d.y) / 160), .35, 8));
    else if (d.kind === "width") {
      const next = clamp((d.high - d.low) * Math.exp((x - d.x) / 200), domainSpan / map.shape[1] * 12, domainSpan);
      const mid = (d.low + d.high) / 2, low = clamp(mid - next / 2, domain.low, domain.high - next);
      setWindowPrice({ low, high: low + next });
    } else { const visible = d.high - d.low, delta = -(x - d.x) / Math.max(1, r.width - g.left - g.right) * visible, low = clamp(d.low + delta, domain.low, domain.high - visible); setWindowPrice({ low, high: low + visible }); }
  };
  const onBrushDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, left = (view.low - domain.low) / domainSpan * r.width, right = (view.high - domain.low) / domainSpan * r.width;
    const kind = Math.abs(x - left) < 16 ? "left" : Math.abs(x - right) < 16 ? "right" : x > left && x < right ? "brush" : "pan";
    brushDrag.current = { kind, x, y: 0, low: view.low, high: view.high, scale: 1 };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (kind === "pan") shiftWindow((x - (left + right) / 2) / r.width * domainSpan);
  };
  const onBrushMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (brushDrag.current && e.buttons === 0) brushDrag.current = null;
    const d = brushDrag.current, node = brush.current; if (!d || !node) return;
    const r = node.getBoundingClientRect(), delta = (e.clientX - r.left - d.x) / r.width * domainSpan, min = domainSpan / map.shape[1] * 12;
    if (d.kind === "left") setWindowPrice({ low: clamp(d.low + delta, domain.low, d.high - min), high: d.high });
    else if (d.kind === "right") setWindowPrice({ low: d.low, high: clamp(d.high + delta, d.low + min, domain.high) });
    else if (d.kind === "brush") { const width = d.high - d.low, low = clamp(d.low + delta, domain.low, domain.high - width); setWindowPrice({ low, high: low + width }); }
  };
  return <div className="relative flex h-full min-h-[340px] min-w-0 flex-1 flex-col overflow-hidden rounded-md border border-white/10 bg-[#070b12] ">
    <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 p-2 font-mono text-ui-xs shrink-0">
      <div className="flex flex-wrap items-center gap-2 px-2 text-[#99acc5]">
        {showZones&&<><span className="text-rose-300">■ Long</span><span className="text-sky-300">■ Short</span>
         <span>{ru?"Линии — накопленный объём":"Lines show cumulative exposure"}</span></>}
        {!showZones&&<span>{ru?"Сумма по ценовым уровням":"Reports by price level"}</span>}
      </div>
      <div className="flex items-center gap-1 rounded border border-white/15 bg-[#080d16]/95 p-1 text-[#b4c4d7]" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
        <span className="px-1">{ru ? "Ширина" : "Width"} {Math.round(span / initialSpan * 100)}%</span>
        <button aria-label={ru ? "Уменьшить ширину" : "Narrow width"} onClick={() => zoomWidth(.8)} className="inline-flex min-h-6 min-w-6 items-center justify-center max-md:min-h-8 max-md:min-w-8 rounded border border-white/15 px-1.5 hover:bg-white/10">−</button>
        <button aria-label={ru ? "Увеличить ширину" : "Widen width"} onClick={() => zoomWidth(1.25)} className="inline-flex min-h-6 min-w-6 items-center justify-center max-md:min-h-8 max-md:min-w-8 rounded border border-white/15 px-1.5 hover:bg-white/10">+</button>
        <span className="mx-1 h-4 w-px bg-white/15"/>
        <span className="px-1">{ru ? "Высота" : "Height"} {Math.round(heightScale * 100)}%</span>
        <button aria-label={ru ? "Уменьшить высоту" : "Lower height"} onClick={() => setHeightScale(v => clamp(v / 1.25, .35, 8))} className="inline-flex min-h-6 min-w-6 items-center justify-center max-md:min-h-8 max-md:min-w-8 rounded border border-white/15 px-1.5 hover:bg-white/10">−</button>
        <button aria-label={ru ? "Увеличить высоту" : "Raise height"} onClick={() => setHeightScale(v => clamp(v * 1.25, .35, 8))} className="inline-flex min-h-6 min-w-6 items-center justify-center max-md:min-h-8 max-md:min-w-8 rounded border border-white/15 px-1.5 hover:bg-white/10">+</button>
        <button aria-label={ru ? "Сбросить масштаб" : "Reset scale"} onClick={() => { setWindowPrice(null); setHeightScale(1); }} className="inline-flex min-h-6 min-w-6 items-center justify-center max-md:min-h-8 max-md:min-w-8 px-1 text-amber-200 hover:text-white">↺</button>
      </div>
    </div>
    <div ref={wrap} className="relative min-h-0 flex-1 touch-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }} onPointerLeave={() => setHover(null)} onDoubleClick={() => { setWindowPrice(null); setHeightScale(1); onSelectPrice(null); }} onWheel={e => { e.preventDefault(); if (e.shiftKey) setHeightScale(v => clamp(v * Math.exp(-e.deltaY / 500), .35, 8)); else { const r = e.currentTarget.getBoundingClientRect(), anchor = view.low + clamp((e.clientX - r.left - geo().left) / Math.max(1, r.width - geo().left - geo().right), 0, 1) * span; zoomWidth(Math.exp(clamp(e.deltaY / 550, -.6, .6)), anchor); } }}>
      <canvas ref={canvas} onKeyDown={e=>{
        if(e.key==="ArrowLeft"||e.key==="ArrowRight")shiftWindow((e.key==="ArrowLeft"?-1:1)*span*.1);
        else if(e.key==="+"||e.key==="="||e.key==="-")zoomWidth(e.key==="-"?1.25:.8);
        else if(e.key==="ArrowUp"||e.key==="ArrowDown")setHeightScale(h=>clamp(h*(e.key==="ArrowUp"?1.25:.8),.35,8));
        else if(e.key==="Home"){setWindowPrice(null);setHeightScale(1);}
        else return;
        e.preventDefault();
      }} tabIndex={0} aria-label={ru ? "Расчётные зоны и события бирж по цене" : "Estimated zones and reported liquidations by price"} className="h-full w-full"/>
    </div>
    <div className="border-t border-white/10 px-[4%] pb-2 pt-1"><div ref={brush} aria-label={ru ? "Выбор диапазона цен" : "Select price range"} className="relative h-8 cursor-ew-resize touch-none overflow-hidden rounded bg-[#0e1727]" onPointerDown={onBrushDown} onPointerMove={onBrushMove} onPointerUp={() => { brushDrag.current = null; }} onPointerCancel={() => { brushDrag.current = null; }} onLostPointerCapture={() => { brushDrag.current = null; }}>
      <div className="absolute inset-y-0 rounded border border-sky-400/60 bg-sky-400/15" style={{ left: `${(view.low - domain.low) / domainSpan * 100}%`, width: `${span / domainSpan * 100}%` }}><span className="absolute -left-1 top-1/2 h-5 w-2 -translate-y-1/2 rounded bg-sky-200"/><span className="absolute -right-1 top-1/2 h-5 w-2 -translate-y-1/2 rounded bg-sky-200"/></div>
      <span className="absolute left-2 top-1.5 font-mono text-ui-xs text-white/40">{priceText(domain.low)}</span><span className="absolute right-2 top-1.5 font-mono text-ui-xs text-white/40">{priceText(domain.high)}</span>
    </div></div>
    <p className="border-t border-white/10 px-3 py-1 font-mono text-ui-xs text-[#8f9fb3]">
      {priceText(view.low)} – {priceText(view.high)} · {ru?"← → сдвиг · + / − масштаб · ↑ ↓ высота":"← → pan · + / − zoom · ↑ ↓ height"}
    </p>
  </div>;
}
