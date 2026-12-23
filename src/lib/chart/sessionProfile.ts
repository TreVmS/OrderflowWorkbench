import type { NativeBand, NativePriceLine } from "@/components/chart/NativeChart";

/**
 * Volume profiles per trading session and the points of control (POC) that price has not
 * revisited. Built from 5-minute bars: each bar's volume is spread evenly over the price
 * range it traded, so the POC is an estimate of where most volume printed, not a tick-level
 * count. Sessions are fixed UTC windows (no daylight-saving shifts).
 */
export type SessionId = "asia" | "europe" | "us";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const SESSIONS: { id: SessionId; startH: number; endH: number; color: string }[] = [
  { id: "asia", startH: 0, endH: 8, color: "rgba(126,176,255," },
  { id: "europe", startH: 8, endH: 14.5, color: "rgba(190,150,255," },
  { id: "us", startH: 14.5, endH: 21, color: "rgba(229,182,107," },
];

export interface ProfileBar {
  at: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SessionProfile {
  id: SessionId;
  day: number;
  start: number;
  end: number;
  complete: boolean;
  poc: number;
  vah: number;
  val: number;
  high: number;
  low: number;
  volume: number;
}

export interface NakedPoc {
  id: SessionId;
  day: number;
  price: number;
  from: number;
  /** When price first traded through the level after the session ended; null while untested. */
  touchedAt: number | null;
}

export function sessionOf(at: number): { id: SessionId; day: number; start: number; end: number } | null {
  const day = Math.floor(at / DAY) * DAY;
  const hours = (at - day) / HOUR;
  const s = SESSIONS.find((x) => hours >= x.startH && hours < x.endH);
  return s ? { id: s.id, day, start: day + s.startH * HOUR, end: day + s.endH * HOUR } : null;
}

/** 1, 2, 5 × 10^n at or above `raw`. */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const exp = Math.floor(Math.log10(raw));
  const base = 10 ** exp;
  const m = raw / base;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * base;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

function profileOf(bars: ProfileBar[], step: number): { poc: number; vah: number; val: number } | null {
  const bins = new Map<number, number>();
  for (const b of bars) {
    if (!(b.volume > 0) || !(b.high >= b.low) || !(b.low > 0)) continue;
    const lo = Math.floor(b.low / step);
    const hi = Math.floor(b.high / step);
    // Bound allocation on bad scale/tick input. Do not pretend a truncated
    // histogram is complete when an upstream observation is inconsistent.
    if(!Number.isSafeInteger(lo)||!Number.isSafeInteger(hi)||hi-lo>8192||bins.size>16384)return null;
    if (hi === lo) {
      bins.set(lo, (bins.get(lo) ?? 0) + b.volume);
      continue;
    }
    // Volume per price unit is flat across the bar's range; a bin gets the share it overlaps.
    const range = b.high - b.low;
    for (let i = lo; i <= hi; i++) {
      const overlap = Math.min(b.high, (i + 1) * step) - Math.max(b.low, i * step);
      if (overlap > 0) bins.set(i, (bins.get(i) ?? 0) + (b.volume * overlap) / range);
    }
  }
  if (!bins.size) return null;
  // Populated bins in price order; the value area grows over neighbours, skipping empty prices.
  const sorted = [...bins.entries()].sort((x, y) => x[0] - y[0]);
  let pocPos = 0;
  let total = 0;
  sorted.forEach(([, v], pos) => {
    total += v;
    if (v > sorted[pocPos][1]) pocPos = pos;
  });
  let lo = pocPos;
  let hi = pocPos;
  let inside = sorted[pocPos][1];
  while (inside < total * 0.7 && (lo > 0 || hi < sorted.length - 1)) {
    const below = lo > 0 ? sorted[lo - 1][1] : -1;
    const above = hi < sorted.length - 1 ? sorted[hi + 1][1] : -1;
    if (below >= above) {
      lo -= 1;
      inside += below;
    } else {
      hi += 1;
      inside += above;
    }
  }
  return { poc: (sorted[pocPos][0] + 0.5) * step, vah: (sorted[hi][0] + 1) * step, val: sorted[lo][0] * step };
}

export function buildProfiles(bars: ProfileBar[], now = Date.now()): SessionProfile[] {
  const valid = bars.filter((b) => Number.isFinite(b.at) && b.volume > 0 && b.low > 0 && b.high >= b.low);
  if (!valid.length) return [];
  // One tick size for every session so POCs from different days sit on the same grid.
  const step = niceStep(median(valid.map((b) => b.close)) * 0.0004);
  const groups = new Map<string, { meta: NonNullable<ReturnType<typeof sessionOf>>; bars: ProfileBar[] }>();
  for (const b of valid) {
    const meta = sessionOf(b.at);
    if (!meta) continue;
    const key = `${meta.day}:${meta.id}`;
    const g = groups.get(key) ?? { meta, bars: [] };
    g.bars.push(b);
    groups.set(key, g);
  }
  const out: SessionProfile[] = [];
  for (const { meta, bars: sessionBars } of groups.values()) {
    const p = profileOf(sessionBars, step);
    if (!p) continue;
    out.push({
      id: meta.id,
      day: meta.day,
      start: meta.start,
      end: meta.end,
      complete: now >= meta.end,
      ...p,
      high: Math.max(...sessionBars.map((b) => b.high)),
      low: Math.min(...sessionBars.map((b) => b.low)),
      volume: sessionBars.reduce((s, b) => s + b.volume, 0),
    });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** POCs of finished sessions, each with the first later bar that traded through it. */
export function nakedPocs(profiles: SessionProfile[], bars: ProfileBar[]): NakedPoc[] {
  const ordered = [...bars].sort((a, b) => a.at - b.at);
  return profiles
    .filter((p) => p.complete)
    .map((p) => {
      const hit = ordered.find((b) => b.at >= p.end && b.low <= p.poc && b.high >= p.poc);
      return { id: p.id, day: p.day, price: p.poc, from: p.end, touchedAt: hit ? hit.at : null };
    });
}

const DAY_LABEL = (day: number) => new Date(day).toISOString().slice(5, 10);
const NAME: Record<SessionId, { en: string; ru: string }> = {
  asia: { en: "Asia", ru: "Азия" },
  europe: { en: "Europe", ru: "Европа" },
  us: { en: "US", ru: "США" },
};
export const sessionName = (id: SessionId, ru: boolean) => (ru ? NAME[id].ru : NAME[id].en);

/** Chart layers: value area band + POC segment per recent session, and untested POCs to the right edge. */
export function sessionOverlay(
  profiles: SessionProfile[],
  naked: NakedPoc[],
  { ru = false, sessions = 30, now = Date.now() }: { ru?: boolean; sessions?: number; now?:number } = {},
): { bands: NativeBand[]; priceLines: NativePriceLine[] } {
  const recent = profiles.slice(-sessions);
  const bands: NativeBand[] = [];
  const priceLines: NativePriceLine[] = [];
  for (const p of recent) {
    const color = SESSIONS.find((s) => s.id === p.id)!.color;
    const through = Math.min(p.end,now);
    if(through<=p.start)continue;
    bands.push({
      id: `session:${p.day}:${p.id}`,
      color: `${color}0.055)`,
      points: [
        { at: p.start, lower: p.val, upper: p.vah },
        { at: through, lower: p.val, upper: p.vah },
      ],
    });
    priceLines.push({ value: p.poc, color: `${color}0.52)`, from: p.start, to: through, solid: true });
  }
  for (const n of naked) {
    if (n.touchedAt != null) continue;
    if (!recent.some((p) => p.day === n.day && p.id === n.id) && naked.filter((x) => x.touchedAt == null).length > 12) continue;
    priceLines.push({
      value: n.price,
      color: "#e5b66b99",
      label: `nPOC ${sessionName(n.id, ru)} ${DAY_LABEL(n.day)}`,
      from: n.from,
    });
  }
  return { bands, priceLines };
}
