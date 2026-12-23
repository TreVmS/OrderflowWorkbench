import type { BookDepth, WireBook, WireLevel } from "./wire";

/** Last known near-book history has a separate bounded budget, never the live envelope. */
export const NEAR_SAMPLE_LEVELS = 100;
export function nearSample(frame: WireBook, ts = frame.ts): WireBook {
  return { ...frame, ts, bids: frame.bids.slice(0, NEAR_SAMPLE_LEVELS), asks: frame.asks.slice(0, NEAR_SAMPLE_LEVELS),
    depth: frame.depth && { ...frame.depth, scope: "near-sample" } };
}

function levelNumber(x: unknown) {
  if (typeof x !== "number" && (typeof x !== "string" || !x.trim())) return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}
/** Null/blank does not mean a zero-size delete. Malformed partial deltas require a new seed. */
export function readBookSide(raw: unknown, snapshot: boolean): WireLevel[] | null {
  if (raw === undefined && !snapshot) return [];
  if (!Array.isArray(raw)) return null;
  const out: WireLevel[] = [];
  function put(x: unknown,y: unknown){
    const p = levelNumber(x), q = levelNumber(y);
    if (p == null || p <= 0 || q == null || q < 0) return false;
    out.push([p, q]); return true;
  }
  if (raw.length && !Array.isArray(raw[0])) {
    if (raw.length % 2) return null;
    for (let i=0;i<raw.length;i+=2) if (!put(raw[i],raw[i+1])) return null;
  } else {
    for (const row of raw) if (!Array.isArray(row) || row.length<2 || !put(row[0],row[1])) return null;
  }
  return out;
}

const nonnegativeInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
function depthMetadata(value: unknown): value is BookDepth {
  if (!value || typeof value !== "object") return false;
  const d = value as Partial<BookDepth>;
  return (d.scope === "received" || d.scope === "waiting" || d.scope === "near-sample") &&
    (d.clock === "exchange" || d.clock === "receipt") && typeof d.receivedAt === "number" && Number.isFinite(d.receivedAt) && d.receivedAt >= 0 &&
    nonnegativeInt(d.revision) && nonnegativeInt(d.corrected) && nonnegativeInt(d.retainedBids) && nonnegativeInt(d.retainedAsks) &&
    (d.reason == null || d.reason === "invalid" || d.reason === "resync" || d.reason === "capacity" || d.reason === "disconnect");
}
function publishedLevels(levels: unknown, descending: boolean): levels is WireLevel[] {
  if (!Array.isArray(levels)) return false;
  let last = descending ? Infinity : -Infinity;
  for (const row of levels) {
    if (!Array.isArray(row) || !Number.isFinite(row[0]) || row[0] <= 0 || !Number.isFinite(row[1]) || row[1] <= 0 ||
      (descending ? row[0] >= last : row[0] <= last)) return false;
    last = row[0];
  }
  return true;
}
/** Complete published L2 frames, not exchange deltas. Invalid or archived rows must never enter current numeric totals.
 * Validate once on intake without allocating another copy of either price array. Legacy origins do not report their depth limit. */
export function readPublishedBook(value: unknown): WireBook | null {
  if (!value || typeof value !== "object") return null;
  const frame = value as Partial<WireBook>;
  if (!nonnegativeInt(frame.venue) || typeof frame.ts !== "number" || !Number.isFinite(frame.ts) || frame.ts <= 0) return null;
  if (frame.epoch !== undefined && !nonnegativeInt(frame.epoch)) return null;
  const mark = frame.epoch === undefined ? {} : {epoch: frame.epoch};
  const {venue, ts} = frame;
  const depth = depthMetadata(frame.depth) ? frame.depth : undefined;
  const rejected = (observedIssue: "invalid" | "sample"): WireBook => ({ venue, ts, ...mark, bids: [], asks: [], ...(depth && {depth}), observedIssue });
  if (frame.depth != null && !depth) return rejected("invalid");
  if (depth?.scope === "near-sample") return rejected("sample");
  if (depth?.scope === "waiting") return {venue, ts, ...mark, bids: [], asks: [], depth};
  if (!publishedLevels(frame.bids, true) || !publishedLevels(frame.asks, false) ||
      (depth && (depth.retainedBids !== frame.bids.length || depth.retainedAsks !== frame.asks.length))) return rejected("invalid");
  return { venue, ts, ...mark, bids: frame.bids, asks: frame.asks, ...(depth && {depth}) };
}

/** An untagged legacy frame is only attributable to its subscribed instrument; it cannot prove an epoch. */
export function bookMatchesEpoch(expected: number, book: WireBook): boolean {
  return book.epoch === undefined || book.epoch === expected;
}

/** Revisions order complete frames, even when an exchange timestamp moves backwards on a new snapshot. */
export function acceptObservedBook(previous: WireBook | undefined, next: WireBook): boolean {
  if (!previous) return true;
  if (previous.depth && next.depth) return next.depth.revision > previous.depth.revision;
  return next.ts >= previous.ts;
}
