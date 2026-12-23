import type { FsaeZone } from "@/lib/api/types";
import { barOpenUnixSec } from "@/lib/barTime";

/** FSAE grid can extend ~35% from spot — keep in sync with pipeline config. */
export const FSAE_MAX_PRICE_DISTANCE_RATIO = 0.42;

export type FsaeTouchApproach = "from_above" | "from_below";
export type FsaeTouchLine = "low" | "high";

export interface FsaeTouch {
  ts_open: string;
  price: number;
  line: FsaeTouchLine;
  approach: FsaeTouchApproach;
  score?: number;
}

function asFiniteNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function isZoneRow(raw: unknown): raw is FsaeZone {
  if (!raw || typeof raw !== "object") return false;
  const z = raw as Record<string, unknown>;
  const lo = asFiniteNumber(z.zone_low);
  const hi = asFiniteNumber(z.zone_high);
  return lo != null && hi != null;
}

function normalizeZone(raw: FsaeZone): FsaeZone {
  return {
    zone_low: asFiniteNumber(raw.zone_low)!,
    zone_high: asFiniteNumber(raw.zone_high)!,
    anomaly_score: asFiniteNumber(raw.anomaly_score) ?? undefined,
    confidence: asFiniteNumber(raw.confidence) ?? undefined,
  };
}

/** Normalize API payload → zone list (array or nested under critical_zones / detail). */
export function extractFsaeZones(payload: unknown): FsaeZone[] {
  if (Array.isArray(payload)) {
    return payload.filter(isZoneRow).map(normalizeZone);
  }
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const candidates = [obj.critical_zones];
    if (obj.detail && typeof obj.detail === "object") {
      candidates.push((obj.detail as Record<string, unknown>).critical_zones);
    }
    // Chart may store already-normalized { critical_zones } or full Ultimate payload
    for (const nested of candidates) {
      if (Array.isArray(nested)) {
        const zones = nested.filter(isZoneRow).map(normalizeZone);
        if (zones.length > 0) return zones;
      }
    }
  }
  return [];
}

/** Latest bar point that actually carries zones (not only the last row). */
export function latestFsaeZones(points: { ts_open: string; payload?: unknown | null }[]): FsaeZone[] {
  const sorted = [...points].sort((a, b) => b.ts_open.localeCompare(a.ts_open));
  for (const pt of sorted) {
    const zones = extractFsaeZones(pt.payload);
    if (zones.length > 0) return zones;
  }
  return [];
}

export function fsaeZoneNearPrice(price: number, ref: number, maxRatio = FSAE_MAX_PRICE_DISTANCE_RATIO): boolean {
  if (!(ref > 0)) return true;
  const lo = ref * (1 - maxRatio);
  const hi = ref * (1 + maxRatio);
  return price >= lo && price <= hi;
}

function finite(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/** True when candle range intersects a horizontal FSAE line. */
export function barTouchesLine(
  bar: { high: number | null; low: number | null },
  line: number,
  epsRatio = 1e-9,
): boolean {
  if (!finite(bar.high) || !finite(bar.low) || !finite(line)) return false;
  let high = bar.high;
  let low = bar.low;
  if (high < low) [high, low] = [low, high];
  const eps = Math.max(Math.abs(line) * epsRatio, 1e-12);
  return low - eps <= line && line <= high + eps;
}

/** Approach direction from previous close relative to the touched line. */
export function approachForTouch(
  prevClose: number | null | undefined,
  line: number,
): FsaeTouchApproach | null {
  if (!finite(prevClose) || !finite(line)) return null;
  if (prevClose > line) return "from_above";
  if (prevClose < line) return "from_below";
  return null;
}

function zoneLines(zones: FsaeZone[]): { line: FsaeTouchLine; price: number; score?: number }[] {
  const out: { line: FsaeTouchLine; price: number; score?: number }[] = [];
  for (const z of zones) {
    const score = z.anomaly_score ?? z.confidence;
    if (finite(z.zone_low)) out.push({ line: "low", price: z.zone_low, score });
    if (finite(z.zone_high)) out.push({ line: "high", price: z.zone_high, score });
  }
  return out;
}

/** Detect FSAE line touches for one bar with approach direction. */
export function detectFsaeLineTouches(args: {
  bar: { ts_open: string; high: number | null; low: number | null };
  prevClose: number | null | undefined;
  zones: FsaeZone[];
}): FsaeTouch[] {
  const { bar, prevClose, zones } = args;
  const touches: FsaeTouch[] = [];
  const seen = new Set<string>();
  for (const { line, price, score } of zoneLines(zones)) {
    if (!barTouchesLine(bar, price)) continue;
    const approach = approachForTouch(prevClose, price);
    if (!approach) continue;
    const key = `${line}:${price.toFixed(10)}:${approach}`;
    if (seen.has(key)) continue;
    seen.add(key);
    touches.push({
      ts_open: bar.ts_open,
      price,
      line,
      approach,
      score,
    });
  }
  return touches;
}

/**
 * Detect touches of a fixed zone set (typically the zones drawn as chart
 * price lines) across candle history.
 */
export function detectFsaeTouchesAgainstZones(args: {
  bars: { ts_open: string; high: number | null; low: number | null; close: number | null }[];
  zones: FsaeZone[];
}): FsaeTouch[] {
  if (args.zones.length === 0) return [];
  const orderedBars = [...args.bars]
    .map((b) => ({ bar: b, sec: barOpenUnixSec(b.ts_open) }))
    .filter((b) => b.sec > 0)
    .sort((a, b) => a.sec - b.sec);

  const out: FsaeTouch[] = [];
  for (let i = 0; i < orderedBars.length; i++) {
    const { bar } = orderedBars[i]!;
    const prevClose = i > 0 ? orderedBars[i - 1]!.bar.close : null;
    out.push(...detectFsaeLineTouches({ bar, prevClose, zones: args.zones }));
  }
  return out;
}

/**
 * Align FSAE history points to bars and collect directional touches.
 *
 * Uses unix-second keys (ISO `Z` vs `+00:00` still match) and forward-fills
 * the latest known zones onto later candles.
 *
 * Chart overlays that draw `latestFsaeZones` as horizontal price lines should
 * prefer `detectFsaeTouchesAgainstZones` with those same zones — per-bar FSAE
 * zones sit away from spot by construction and almost never self-touch.
 */
export function detectFsaeTouchesForSeries(args: {
  bars: { ts_open: string; high: number | null; low: number | null; close: number | null }[];
  points: { ts_open: string; payload?: unknown | null }[];
}): FsaeTouch[] {
  const orderedBars = [...args.bars]
    .map((b) => ({ bar: b, sec: barOpenUnixSec(b.ts_open) }))
    .filter((b) => b.sec > 0)
    .sort((a, b) => a.sec - b.sec);

  const orderedPoints = [...args.points]
    .map((p) => {
      const sec = barOpenUnixSec(p.ts_open);
      if (sec <= 0) return null;
      const zones = extractFsaeZones(p.payload);
      if (zones.length === 0) return null;
      return { sec, zones };
    })
    .filter((p): p is { sec: number; zones: FsaeZone[] } => p != null)
    .sort((a, b) => a.sec - b.sec);

  if (orderedBars.length === 0 || orderedPoints.length === 0) return [];

  const out: FsaeTouch[] = [];
  let pointIdx = 0;
  let activeZones: FsaeZone[] | null = null;

  for (let i = 0; i < orderedBars.length; i++) {
    const { bar, sec } = orderedBars[i]!;
    while (pointIdx < orderedPoints.length && orderedPoints[pointIdx]!.sec <= sec) {
      activeZones = orderedPoints[pointIdx]!.zones;
      pointIdx++;
    }
    if (!activeZones || activeZones.length === 0) continue;
    const prevClose = i > 0 ? orderedBars[i - 1]!.bar.close : null;
    out.push(...detectFsaeLineTouches({ bar, prevClose, zones: activeZones }));
  }
  return out;
}

export function fsaeAboveBelowFlags(args: {
  high: number | null;
  low: number | null;
  prevClose: number | null | undefined;
  zones: FsaeZone[];
}): { fsae_above: 0 | 1; fsae_below: 0 | 1 } {
  const touches = detectFsaeLineTouches({
    bar: { ts_open: "", high: args.high, low: args.low },
    prevClose: args.prevClose,
    zones: args.zones,
  });
  let fsae_above: 0 | 1 = 0;
  let fsae_below: 0 | 1 = 0;
  for (const t of touches) {
    if (t.approach === "from_above") fsae_above = 1;
    if (t.approach === "from_below") fsae_below = 1;
  }
  return { fsae_above, fsae_below };
}
