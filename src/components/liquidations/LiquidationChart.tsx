"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries, createChart, CrosshairMode, LineStyle, TickMarkType,
  type AutoscaleInfo, type IChartApi, type IPriceLine, type IPrimitivePaneRenderer, type IPrimitivePaneView, type ISeriesApi,
  type ISeriesPrimitive, type Logical, type SeriesAttachedParameter, type Time, type UTCTimestamp,
} from "lightweight-charts";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import { buildGrid, clusterPrints, exposureTexture, logicalOf, type MapGrid, type PrintMark } from "@/lib/liquidations/grid";
import { viewRange } from "@/lib/liquidations/display";
import { mapCell, type LiquidationMap, type MapMode } from "@/lib/liquidations/map";
import { printRadius, PRINT_COLORS, type Print } from "@/lib/liquidations/prints";
import { paintPrintMark } from "@/lib/liquidations/render";

type Target = NonNullable<LiquidationMap["targets"]>[number];
export type ChartFocus = { price: number; time?: number; nonce: number };

const BG = "#060a11", GRID = "#ffffff10", AXIS = "#91a0b5", LIVE = "#e7d685";
const LONG = "#ee8c9c", SHORT = "#70bfff";
const money = (v: number) => new Intl.NumberFormat("en", { notation: "compact", style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(v);
const fmtPrice = (p: number) => p.toLocaleString("en", { maximumFractionDigits: p < 1 ? 6 : 2 });
function priceFormat(price: number) {
  const precision = price >= 1000 ? 1 : price >= 10 ? 2 : price >= 1 ? 4 : Math.min(8, Math.max(4, Math.ceil(-Math.log10(price)) + 3));
  return { type: "price" as const, precision, minMove: Math.pow(10, -precision) };
}

/** Linear bar-index → x mapping of the current view (media pixels). */
function xMapper(chart: IChartApi) {
  const ts = chart.timeScale(), x0 = ts.logicalToCoordinate(0 as Logical), x1 = ts.logicalToCoordinate(1 as Logical);
  if (x0 == null || x1 == null) return null;
  const spacing = x1 - x0;
  return (logical: number) => x0 + logical * spacing;
}

type Layers = { map: LiquidationMap; grid: MapGrid; mode: MapMode; gain: number; zones: boolean; prints: Print[] | null; reference: number };

/** Estimated exposure: drawn bin by bin at exact price-edge coordinates, snapped to device pixels (no seams). */
class HeatmapPrimitive implements ISeriesPrimitive<Time> {
  layers: Layers | null = null;
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Candlestick"> | null = null;
  private request: (() => void) | null = null;
  private readonly view: IPrimitivePaneView = { zOrder: () => "bottom", renderer: () => this.renderer };
  private readonly views = [this.view];
  private readonly renderer: IPrimitivePaneRenderer = { draw: (target) => this.draw(target) };
  attached(p: SeriesAttachedParameter<Time>) { this.chart = p.chart as IChartApi; this.series = p.series as ISeriesApi<"Candlestick">; this.request = p.requestUpdate; }
  detached() { this.chart = this.series = this.request = null; }
  update(layers: Layers) { this.layers = layers; this.request?.(); }
  paneViews() { return this.views; }
  private draw(target: CanvasRenderingTarget2D) {
    const L = this.layers, chart = this.chart, series = this.series;
    if (!L || !L.zones || !chart || !series || L.mode === "real") return;
    const xOf = xMapper(chart), range = chart.timeScale().getVisibleLogicalRange();
    if (!xOf || !range) return;
    const texture = exposureTexture(L.map, L.grid, L.mode, L.gain), W = texture.width, edges = L.map.price_edges;
    const from = Math.max(0, Math.floor(range.from - 1)), to = Math.min(W, Math.ceil(range.to + 2));
    if (to <= from) return;
    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hpr, verticalPixelRatio: vpr, bitmapSize }) => {
      const x0 = Math.round(xOf(from - .5) * hpr), x1 = Math.round(xOf(to - .5) * hpr);
      if (x1 <= x0) return;
      ctx.save(); ctx.globalAlpha=.78; ctx.imageSmoothingEnabled = false;
      let below = series.priceToCoordinate(edges[0]);
      for (let b = 0; b < edges.length - 1; b++) {
        const above = series.priceToCoordinate(edges[b + 1]);
        if (above == null || below == null) { below = above; continue; }
        const yTop = Math.round(above * vpr), yBottom = Math.round(below * vpr);
        below = above;
        if (yBottom < 0 || yTop > bitmapSize.height) continue;
        ctx.drawImage(texture, from, b, to - from, 1, x0, yTop, x1 - x0, Math.max(1, yBottom - yTop));
      }
      ctx.restore();
    });
  }
}

/** Registered prints: merged per side within 4 px, area ∝ notional, drawn in device pixels above the candles. */
class PrintsPrimitive implements ISeriesPrimitive<Time> {
  layers: Layers | null = null;
  marks: PrintMark[] = [];
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Candlestick"> | null = null;
  private request: (() => void) | null = null;
  private readonly view: IPrimitivePaneView = { zOrder: () => "top", renderer: () => this.renderer };
  private readonly views = [this.view];
  private readonly renderer: IPrimitivePaneRenderer = { draw: (target) => this.draw(target) };
  attached(p: SeriesAttachedParameter<Time>) { this.chart = p.chart as IChartApi; this.series = p.series as ISeriesApi<"Candlestick">; this.request = p.requestUpdate; }
  detached() { this.chart = this.series = this.request = null; }
  update(layers: Layers) { this.layers = layers; this.request?.(); }
  paneViews() { return this.views; }
  private draw(target: CanvasRenderingTarget2D) {
    this.marks = [];
    const L = this.layers, chart = this.chart, series = this.series;
    if (!L?.prints?.length || !chart || !series) return;
    const xOf = xMapper(chart);
    if (!xOf) return;
    target.useMediaCoordinateSpace(({ mediaSize }) => {
      const points: { x: number; y: number; print: Print }[] = [];
      for (const print of L.prints!) {
        const x = xOf(logicalOf(L.grid, print.timestamp)), y = series.priceToCoordinate(print.price);
        if (y == null || x < -8 || x > mediaSize.width + 8 || y < -8 || y > mediaSize.height + 8) continue;
        points.push({ x, y, print });
      }
      this.marks = clusterPrints(points);
    });
    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: pr }) => {
      ctx.save();
      for (const m of this.marks) paintPrintMark(ctx, Math.round(m.x * pr) + .5, Math.round(m.y * pr) + .5, printRadius(m.notional, L.reference), m.side, pr);
      ctx.restore();
    });
  }
  hit(x: number, y: number, reference: number) {
    let best: PrintMark | null = null, bestD = Infinity;
    for (const m of this.marks) { const d = Math.hypot(m.x - x, m.y - y); if (d <= printRadius(m.notional, reference) + 3 && d < bestD) { best = m; bestD = d; } }
    return best;
  }
}

type Hover = { x: number; y: number; time: number; price: number; cell: ReturnType<typeof mapCell>; mark: PrintMark | null; target: Target | null };

/**
 * Liq Map heatmap on TradingView Lightweight Charts: the engine owns axes, zoom, pan, touch, crosshair and
 * device-pixel sizing; the estimated texture and the registered prints are series primitives on the same scales.
 */
export default function LiquidationChart({ map, mode, gain, showZones, prints, printScale, priceWindow, targets, selected, onSelectPrice, live, onFollowChange, focus, ru }: {
  map: LiquidationMap; mode: MapMode; gain: number; showZones: boolean; prints: Print[] | null; printScale: number; priceWindow: number;
  targets: Target[]; selected: Target | null; onSelectPrice: (price: number | null) => void; live: number; onFollowChange: (follow: boolean) => void;
  focus: ChartFocus | null; ru: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null), seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const heat = useMemo(() => new HeatmapPrimitive(), []), dots = useMemo(() => new PrintsPrimitive(), []);
  const grid = useMemo(() => buildGrid(map), [map]);
  const gridRef = useRef<MapGrid | null>(null), follow = useRef(true), windowRef = useRef<[number, number]>([0, 1]);
  const state = useRef({ map, targets, printScale, onSelectPrice, onFollowChange, ru });
  state.current = { map, targets, printScale, onSelectPrice, onFollowChange, ru };
  const [hover, setHover] = useState<Hover | null>(null);
  const lines = useRef<IPriceLine[]>([]);

  windowRef.current = viewRange(map, priceWindow);

  const goLive = () => {
    const chart = chartRef.current, g = gridRef.current;
    if (!chart || !g) return;
    const n = g.times.length;
    chart.timeScale().setVisibleLogicalRange({ from: -0.5, to: n - 0.5 + Math.max(2, n * .015) });
    chart.priceScale("right").setAutoScale(true);
    if (!follow.current) { follow.current = true; state.current.onFollowChange(true); }
  };
  const leaveLive = () => { if (follow.current) { follow.current = false; state.current.onFollowChange(false); } };

  useEffect(() => {
    const el = box.current!;
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { color: BG }, textColor: AXIS, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: GRID }, horzLines: { color: GRID } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "#c8d6e270", style: LineStyle.Dotted, labelBackgroundColor: "#1a2333" }, horzLine: { color: "#c8d6e270", style: LineStyle.Dotted, labelBackgroundColor: "#1a2333" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.1)", scaleMargins: { top: .04, bottom: .04 } },
      timeScale: {
        borderColor: "rgba(255,255,255,0.1)", timeVisible: true, secondsVisible: false, rightOffset: 3, minBarSpacing: .2,
        shiftVisibleRangeOnNewBar: false, lockVisibleTimeRangeOnResize: true,
        tickMarkFormatter: (t: Time, type: TickMarkType) => {
          const d = new Date((t as number) * 1000), loc = state.current.ru ? "ru" : "en";
          return type <= TickMarkType.DayOfMonth ? d.toLocaleDateString(loc, { month: "short", day: "numeric" }) : d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
        },
      },
      localization: { timeFormatter: (t: Time) => new Date((t as number) * 1000).toLocaleString(state.current.ru ? "ru" : "en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) },
      handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: { time: true, price: true }, axisDoubleClickReset: { time: true, price: true } },
      kineticScroll: { touch: true, mouse: false },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#4b92f2", downColor: "#d76682", borderUpColor: "#94c4ff", borderDownColor: "#ff98af", wickUpColor: "#a5cdff", wickDownColor: "#ff9eaf",
      lastValueVisible: false, priceLineVisible: false,
      // The selected window (±3% etc.) is the minimum span; visible candles always stay inside it.
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const own = original()?.priceRange, [lo, hi] = windowRef.current;
        return { priceRange: { minValue: Math.min(lo, own?.minValue ?? lo), maxValue: Math.max(hi, own?.maxValue ?? hi) } };
      },
    });
    series.attachPrimitive(heat); series.attachPrimitive(dots);
    chartRef.current = chart; seriesRef.current = series;

    chart.subscribeCrosshairMove((p) => {
      const g = gridRef.current, s = state.current;
      if (!p.point || !g) { setHover(null); return; }
      const logical = chart.timeScale().coordinateToLogical(p.point.x), price = series.coordinateToPrice(p.point.y);
      if (logical == null || price == null) { setHover(null); return; }
      const i=Math.round(logical);
      if(i<0||i>=g.times.length){setHover(null);return;}
      const time = g.times[i];
      const target = s.targets.find((z) => { const y = series.priceToCoordinate(z.price); return y != null && Math.abs(y - p.point!.y) < 7; }) ?? null;
      setHover({ x: p.point.x, y: p.point.y, time, price, cell: mapCell(s.map, time + g.step / 2, price), mark: dots.hit(p.point.x, p.point.y, s.printScale), target });
    });
    chart.subscribeClick((p) => {
      if (!p.point) return;
      const hit = state.current.targets.find((z) => { const y = series.priceToCoordinate(z.price); return y != null && Math.abs(y - p.point!.y) < 9; });
      state.current.onSelectPrice(hit?.price ?? null);
    });
    chart.subscribeDblClick(() => goLive());
    // Any direct manipulation leaves live view; "Return to live" or a double click restores it.
    const leave = () => leaveLive();
    el.addEventListener("pointerdown", leave); el.addEventListener("wheel", leave, { passive: true });
    return () => {
      el.removeEventListener("pointerdown", leave); el.removeEventListener("wheel", leave);
      lines.current = []; chart.remove(); chartRef.current = null; seriesRef.current = null; gridRef.current = null;
    };
  }, []);

  // Data: keep the user's view when a new snapshot slides the window forward.
  useEffect(() => {
    const chart = chartRef.current, series = seriesRef.current;
    if (!chart || !series) return;
    const previous = gridRef.current, view = chart.timeScale().getVisibleLogicalRange();
    series.applyOptions({ priceFormat: priceFormat(map.current_price) });
    series.setData(grid.times.map((t, i) => {
      const time = Math.floor(t / 1000) as UTCTimestamp, c = grid.candles[i];
      return c ? { time, ...c } : { time };
    }));
    gridRef.current = grid;
    if (follow.current || !previous || !view) goLive();
    else {
      const shift = (grid.start - previous.start) / grid.step;
      chart.timeScale().setVisibleLogicalRange({ from: view.from - shift, to: view.to - shift });
    }
  }, [grid]);

  useEffect(() => {
    const layers: Layers = { map, grid, mode, gain, zones: showZones, prints, reference: printScale };
    heat.update(layers); dots.update(layers);
  }, [map, grid, mode, gain, showZones, prints, printScale, heat, dots]);

  useEffect(()=>{goLive();setHover(null);},[live]);
  // Price window change re-enables autoscale on the new window.
  useEffect(() => { chartRef.current?.priceScale("right").setAutoScale(true); }, [priceWindow]);

  // Levels as axis tags only (no lines or dots inside the plot), plus the live price and the selected level.
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    for (const l of lines.current) series.removePriceLine(l);
    lines.current = [series.createPriceLine({ price: map.current_price, color: LIVE, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "" })];
    if (showZones) {
      const top = (side: "long" | "short") => targets.filter((t) => t.side === side).sort((a, b) => b.quote_notional - a.quote_notional).slice(0, 3);
      for (const t of [...top("long"), ...top("short")]) {
        if (t === selected) continue;
        lines.current.push(series.createPriceLine({ price: t.price, color: t.side === "long" ? LONG : SHORT, lineVisible: false, axisLabelVisible: true, axisLabelColor: t.side === "long" ? "#3a1d25" : "#132b40", axisLabelTextColor: t.side === "long" ? LONG : SHORT, title: "" }));
      }
    }
    if (selected) lines.current.push(series.createPriceLine({ price: selected.price, color: selected.side === "long" ? LONG : SHORT, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: `${selected.side.toUpperCase()} ${money(selected.quote_notional)}` }));
  }, [map, targets, selected, showZones]);

  useEffect(() => {
    const chart = chartRef.current, g = gridRef.current;
    if (!focus || !chart || !g) return;
    leaveLive();
    if (focus.time != null) {
      const view = chart.timeScale().getVisibleLogicalRange(), center = logicalOf(g, focus.time);
      const half = view ? (view.to - view.from) / 2 : 40;
      chart.timeScale().setVisibleLogicalRange({ from: center - half, to: center + half });
    }
    const scale = chart.priceScale("right"), r = scale.getVisibleRange();
    const half = Math.max(r ? (r.to - r.from) / 2 : 0, focus.price * .0125);
    scale.setVisibleRange({ from: Math.max(1e-8, focus.price - half), to: focus.price + half });
  }, [focus]);

  const w = box.current?.clientWidth ?? 0, h = box.current?.clientHeight ?? 0;
  const tip = hover && w ? { left: Math.max(4, Math.min(w - 300, hover.x + 14)), top: Math.max(4, Math.min(h - 218, hover.y + 14)) } : null;
  const candle=hover?grid.candles[Math.round((hover.time-grid.start)/grid.step)]:null;
  return <div className="relative h-full w-full">
    <div ref={box} tabIndex={0} onKeyDown={e=>{
      const chart=chartRef.current;
      if(!chart)return;
      const time=chart.timeScale(),r=time.getVisibleLogicalRange();
      if(!r)return;
      if(e.key==="Home"){goLive();e.preventDefault();return;}
      if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","+","-","="].includes(e.key))return;
      leaveLive();e.preventDefault();setHover(null);
      const span=r.to-r.from;
      if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
        const delta=(e.key==="ArrowLeft"?-1:1)*span*.12;
        time.setVisibleLogicalRange({from:r.from+delta,to:r.to+delta});
      }else if(e.key==="ArrowDown"||e.key==="ArrowUp"){
        const p=chart.priceScale("right"),v=p.getVisibleRange();
        if(v){
          const diff=(v.to-v.from)*(e.key==="ArrowUp"?.1:-.125);
          p.setVisibleRange({from:Math.max(1e-8,v.from+diff),to:v.to-diff});
        }
      }else{
        const step=span*(e.key==="-"?-.125:.1);
        time.setVisibleLogicalRange({from:r.from+step,to:r.to-step});
      }
    }} className="absolute inset-0" aria-label={ru ? "Тепловая карта ликвидаций со свечами" : "Liquidation heatmap with price candles"} />
    {hover && tip && <div className="pointer-events-none absolute z-20 w-[290px] rounded border border-white/15 bg-[#080e18]/95 px-3 py-2 font-mono text-[11px] leading-[1.55] text-[#dbe5f4] shadow-lg shadow-black/50" style={tip}>
      <div>{fmtPrice(hover.price)} · {new Date(hover.time).toLocaleString(ru ? "ru" : "en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</div>
      {candle?<div>O {fmtPrice(candle.open)} · H {fmtPrice(candle.high)}<br/>L {fmtPrice(candle.low)} · C {fmtPrice(candle.close)}</div>:
        <div>{ru?"Нет полной свечи":"No complete candle"}</div>}
      {showZones&&<><div className="mt-1 text-[#f9cd65]">{ru ? "Расчётная зона" : "Estimated zone"}</div>
      <div>{hover.cell ? `Long ${money(hover.cell.long)} · Short ${money(hover.cell.short)} · ${ru ? "кач." : "q."} ${(hover.cell.confidence * 100).toFixed(0)}%` : ru ? "Вне истории модели" : "Outside model history"}</div>
      </>}
      {prints&&<><div className="mt-1" style={{ color: hover.mark ? PRINT_COLORS[hover.mark.side] : "#8e9bae" }}>● {ru ? "События бирж" : "Exchange reports"}</div>
      <div>{hover.mark ? markText(hover.mark, ru) : ru ? "Нет отметки здесь" : "No marker here"}</div></>}
      {showZones&&hover.target && <div className="mt-1" style={{ color: hover.target.side === "long" ? LONG : SHORT }}>{ru ? "Зона" : "Zone"} {hover.target.side.toUpperCase()} {fmtPrice(hover.target.price)} · {money(hover.target.quote_notional)} · {ru ? "клик: выбрать" : "click to select"}</div>}
    </div>}
  </div>;
}

function markText(m: PrintMark, ru: boolean) {
  const side = m.side === "long" ? (ru ? "Лонг" : "Long") : m.side === "short" ? (ru ? "Шорт" : "Short") : (ru ? "Сторона ?" : "Side ?");
  if (m.count === 1) {
    const p = m.prints[0];
    const reported=p.reportedPrice&&p.reportedPrice!==p.price?(ru?"Цена биржи ":"Reported ")+fmtPrice(p.reportedPrice)+" · ": "";
    return reported+`${side} ${money(p.notional)} · ${p.exchange || "—"} · ${new Date(p.timestamp).toLocaleTimeString(ru ? "ru" : "en", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
  }
  const venues = [...new Set(m.prints.map((p) => p.exchange).filter(Boolean))].join(", ");
  return `${side} ${money(m.notional)} · ${m.count} ${ru ? "событий" : "events"}${venues ? ` · ${venues}` : ""}`;
}
