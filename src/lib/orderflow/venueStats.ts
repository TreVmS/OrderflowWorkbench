import type { VenueSnap } from "./wire";
import { venueLabel } from "./venues";

/** Signed mid difference in basis points against a reference mid. */
export function midSpreadBp(mid: number, reference: number): number {
  return ((mid - reference) / reference) * 10_000;
}

/** Widest cross-venue mid dislocation, in bp of the mean mid. Needs two quoted venues. */
export function venueDislocation(venues: readonly VenueSnap[]): { bp: number; hi: string; lo: string } | null {
  let hi: VenueSnap | null = null;
  let lo: VenueSnap | null = null;
  let sum = 0;
  let n = 0;
  for (const v of venues) {
    if (v.mid == null || !Number.isFinite(v.mid) || v.mid <= 0) continue;
    sum += v.mid;
    n++;
    if (!hi || v.mid > hi.mid!) hi = v;
    if (!lo || v.mid < lo.mid!) lo = v;
  }
  if (n < 2 || !hi || !lo) return null;
  const mean = sum / n;
  return { bp: ((hi.mid! - lo.mid!) / mean) * 10_000, hi: venueLabel(hi.exchange), lo: venueLabel(lo.exchange) };
}

export type VenueRow = {
  exchange: string;
  label: string;
  lagP50: number | null;
  share: number | null;
  buyShare: number | null;
  spreadBp: number | null;
  /** Quoted spread of the venue's own book, bp of mid. */
  quotedBp: number | null;
  fastest: boolean;
  reference: boolean;
};

/** Race table: lag, 60-second volume share and mid deviation against a reference venue. */
export function venueRace(venues: readonly VenueSnap[], preferred = "bybit"): VenueRow[] {
  const total = venues.reduce((s, v) => s + (Number.isFinite(v.vol) ? v.vol : 0), 0);
  const reference = venues.find((v) => v.exchange === preferred && v.mid != null) ?? venues.find((v) => v.mid != null) ?? null;
  let fastest: string | null = null;
  let best = Number.POSITIVE_INFINITY;
  for (const v of venues) {
    if (v.lagP50 != null && v.lagP50 < best) {
      best = v.lagP50;
      fastest = v.exchange;
    }
  }
  return venues.map((v) => ({
    exchange: v.exchange,
    label: venueLabel(v.exchange),
    lagP50: v.lagP50,
    share: total > 0 ? v.vol / total : null,
    buyShare: v.vol > 0 ? v.buy / v.vol : null,
    spreadBp: reference?.mid && v.mid != null && v.exchange !== reference.exchange ? midSpreadBp(v.mid, reference.mid) : null,
    quotedBp: v.spread != null && v.mid ? (v.spread / v.mid) * 10_000 : null,
    fastest: v.exchange === fastest,
    reference: v.exchange === reference?.exchange,
  }));
}
