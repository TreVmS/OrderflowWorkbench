import type { LiquidationMap, MapMode } from "./map";
import type { Print, PrintSide } from "./prints";

/**
 * Liq Map on a fixed bar grid. The chart engine (Lightweight Charts) places bars by index, so every map column,
 * candle and print is put on one uniform grid of `interval_ms` steps that starts at the first map column.
 * Missing steps stay empty (whitespace), so time never stretches or squeezes between columns.
 */
export type MapGrid = {
  start: number;
  step: number;
  /** Bar open time (ms) of every grid slot. */
  times: number[];
  /** Grid slot of each map column. */
  columnSlot: number[];
  /** Candles aggregated onto grid slots; null where the slot has no candle. */
  candles: ({ open: number; high: number; low: number; close: number } | null)[];
};

export function buildGrid(map: LiquidationMap): MapGrid {
  const step = Math.max(1, map.interval_ms), start = map.timestamps[0];
  const slotOf = (t: number) => Math.floor((t - start) / step + 1e-9);
  const lastColumn = slotOf(map.timestamps.at(-1)!);
  const lastCandle = map.candles.length ? slotOf(map.candles.at(-1)!.timestamp) : lastColumn;
  const count = Math.max(lastColumn, lastCandle) + 1;
  const times = Array.from({ length: count }, (_, i) => start + i * step);
  const candles: MapGrid["candles"] = new Array(count).fill(null);
  for (const c of [...map.candles].sort((a, b) => a.timestamp - b.timestamp)) {
    const i = slotOf(c.timestamp);
    if (i < 0 || i >= count || !(c.high > 0) || !(c.low > 0)) continue;
    const bar = candles[i];
    if (!bar) candles[i] = { open: c.open, high: c.high, low: c.low, close: c.close };
    else { bar.high = Math.max(bar.high, c.high); bar.low = Math.min(bar.low, c.low); bar.close = c.close; }
  }
  return { start, step, times, columnSlot: map.timestamps.map(slotOf), candles };
}

/** Fractional bar index of a time: bar i is centred on index i and covers [times[i], times[i] + step). */
export const logicalOf = (grid: MapGrid, t: number) => (t - grid.start) / grid.step - 0.5;

// Lower half of the scale stays dark so candles and prints read on top of it.
const COLORS = [[10, 18, 43], [29, 36, 83], [39, 74, 123], [30, 126, 144], [56, 168, 146], [194, 164, 74], [249, 205, 101]];
const textures = new WeakMap<LiquidationMap, Map<string, HTMLCanvasElement | ImageData>>();

/**
 * One pixel per (grid slot, price bin): width = grid slots, height = price bins, row 0 = lowest bin.
 * The chart draws it bin by bin at exact price-edge coordinates, so log-spaced bins stay aligned with the axis
 * at every zoom level (no resampling to a fixed pixel height).
 */
export function exposurePixels(map: LiquidationMap, grid: MapGrid, rawMode: MapMode, gain: number): ImageData {
  const mode = rawMode === "long" || rawMode === "short" ? rawMode : "estimated";
  const [T, B] = map.shape, W = grid.times.length;
  const amount = (i: number) => mode === "long" ? map.tiles.long[i] : mode === "short" ? map.tiles.short[i] : map.tiles.long[i] + map.tiles.short[i];
  const values: number[] = [];
  for (let i = 0; i < T * B; i++) { const v = amount(i); if (v > 0) values.push(v); }
  values.sort((a, b) => a - b);
  const scale = values[Math.floor(values.length * .995)] || 1;
  const data = new Uint8ClampedArray(W * B * 4);
  for (let t = 0; t < T; t++) {
    const slot = grid.columnSlot[t];
    if (slot < 0 || slot >= W) continue;
    for (let b = 0; b < B; b++) {
      const i = t * B + b, v = amount(i);
      if (!v) continue;
      const intensity = Math.min(1, Math.pow(v / scale * gain, 1.08));
      if (intensity < .055) continue;
      const pos = intensity * (COLORS.length - 1), a = Math.floor(pos), f = pos - a, next = COLORS[Math.min(a + 1, COLORS.length - 1)];
      const j = (b * W + slot) * 4;
      data[j] = Math.round(COLORS[a][0] + (next[0] - COLORS[a][0]) * f);
      data[j + 1] = Math.round(COLORS[a][1] + (next[1] - COLORS[a][1]) * f);
      data[j + 2] = Math.round(COLORS[a][2] + (next[2] - COLORS[a][2]) * f);
      data[j + 3] = Math.round((8 + intensity * 156) * (.3 + .7 * Math.min(1, map.tiles.confidence[i])));
    }
  }
  return typeof ImageData === "function" ? new ImageData(data, W, B) : ({ data, width: W, height: B } as unknown as ImageData);
}

/** Cached canvas texture for {@link exposurePixels}. */
export function exposureTexture(map: LiquidationMap, grid: MapGrid, mode: MapMode, gain: number): HTMLCanvasElement {
  let variants = textures.get(map);
  if (!variants) { variants = new Map(); textures.set(map, variants); }
  const key = `${mode}:${gain}:${grid.start}:${grid.times.length}`;
  const hit = variants.get(key);
  if (hit instanceof HTMLCanvasElement) return hit;
  const pixels = exposurePixels(map, grid, mode, gain);
  const canvas = document.createElement("canvas");
  canvas.width = pixels.width; canvas.height = pixels.height;
  canvas.getContext("2d")!.putImageData(pixels, 0, 0);
  variants.set(key, canvas);
  while (variants.size > 4) variants.delete(variants.keys().next().value!);
  return canvas;
}

export type PrintMark = { x: number; y: number; notional: number; side: PrintSide; count: number; prints: Print[] };

/**
 * Prints that land within `cell` pixels of each other on the same side become one mark: summed notional at the
 * notional-weighted centre. A cascade of one-second prints then reads as one proportionate dot, not a smear.
 */
export function clusterPrints(points: { x: number; y: number; print: Print }[], cell = 4): PrintMark[] {
  const groups = new Map<string, PrintMark & { sx: number; sy: number }>();
  for (const { x, y, print } of points) {
    const key = `${print.side}:${Math.round(x / cell)}:${Math.round(y / cell)}`;
    const g = groups.get(key);
    if (!g) groups.set(key, { x, y, sx: x * print.notional, sy: y * print.notional, notional: print.notional, side: print.side, count: 1, prints: [print] });
    else { g.sx += x * print.notional; g.sy += y * print.notional; g.notional += print.notional; g.count++; g.prints.push(print); }
  }
  return [...groups.values()]
    .map(({ sx, sy, ...g }) => ({ ...g, x: g.notional > 0 ? sx / g.notional : g.x, y: g.notional > 0 ? sy / g.notional : g.y }))
    .sort((a, b) => a.notional - b.notional);
}
