import type { WireBook } from "@/lib/orderflow/wire";

/**
 * Where the heatmap has no trustworthy book. A black column on a heatmap reads
 * as "no resting size", so time without samples and moments the book was
 * re-seeded after a sequence break are returned as explicit ranges instead.
 */
export type BookHole = { from: number; to: number; kind: "no_samples" | "resync" };

/** Live samples are ~1 s apart and stored snapshots ~30 s, so 40 s without any sample is a hole. */
export const MAX_SAMPLE_GAP_MS = 40_000;
/** Book shown just before a re-seed is suspect; this much time around it is blanked. */
export const RESYNC_GUARD_MS = 3_000;

export function bookHoles(
  frames: readonly WireBook[],
  from: number,
  to: number,
  venueMask: readonly boolean[] = [],
  resyncs: readonly number[] = [],
  maxGapMs = MAX_SAMPLE_GAP_MS,
): BookHole[] {
  const holes: BookHole[] = [];
  let prev: number | null = null;
  for (const f of frames) {
    if (venueMask[f.venue] === false) continue;
    if (f.ts < from - maxGapMs) {
      prev = f.ts;
      continue;
    }
    if (f.ts > to) break;
    const start = prev ?? from;
    if (f.ts - start > maxGapMs) holes.push({ from: Math.max(from, start), to: f.ts, kind: "no_samples" });
    prev = f.ts;
  }
  const last = prev ?? from;
  if (to - last > maxGapMs) holes.push({ from: Math.max(from, last), to, kind: "no_samples" });
  for (const at of resyncs) {
    if (at < from - RESYNC_GUARD_MS || at > to + RESYNC_GUARD_MS) continue;
    holes.push({ from: at - RESYNC_GUARD_MS, to: at + RESYNC_GUARD_MS, kind: "resync" });
  }
  return holes.sort((a, b) => a.from - b.from);
}

export function inHole(holes: readonly BookHole[], ts: number): boolean {
  for (const h of holes) if (ts >= h.from && ts <= h.to) return true;
  return false;
}

/**
 * Records the time of every increase in the live status counters of sequence
 * gaps and book resets, so each re-seed can be marked on the heatmap.
 */
export class ResyncLog {
  private gaps: number | null = null;
  private resets: number | null = null;
  readonly times: number[] = [];

  observe(sequenceGaps: number, bookResets: number, at: number): void {
    if (this.gaps != null && this.resets != null && (sequenceGaps > this.gaps || bookResets > this.resets)) {
      this.times.push(at);
      if (this.times.length > 500) this.times.splice(0, 100);
    }
    this.gaps = sequenceGaps;
    this.resets = bookResets;
  }
}
