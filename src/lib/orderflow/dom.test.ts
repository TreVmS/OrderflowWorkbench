import { describe, expect, it } from "vitest";
import type { WireBook } from "./wire";
import { DOM_BOOK_MAX_AGE_MS, isDomBookFresh, summarizeDomBooks, depthImbalance } from "./dom";

function book(venue: number, bids: number[][], asks: number[][]): WireBook {
  return { venue, ts: 1, bids: bids as WireBook["bids"], asks: asks as WireBook["asks"] };
}

describe("DOM book freshness", () => {
  const current = 10_000;

  it("accepts current books and only a small future clock skew", () => {
    expect(isDomBookFresh({ ...book(0, [], []), ts: current }, current)).toBe(true);
    expect(isDomBookFresh({ ...book(0, [], []), ts: current - DOM_BOOK_MAX_AGE_MS }, current)).toBe(true);
    expect(isDomBookFresh({ ...book(0, [], []), ts: current + 1_000 }, current)).toBe(true);
  });

  it("rejects stale, far-future and invalid timestamps", () => {
    expect(isDomBookFresh({ ...book(0, [], []), ts: current - DOM_BOOK_MAX_AGE_MS - 1 }, current)).toBe(false);
    expect(isDomBookFresh({ ...book(0, [], []), ts: current + 1_001 }, current)).toBe(false);
    expect(isDomBookFresh({ ...book(0, [], []), ts: Number.NaN }, current)).toBe(false);
  });
});

describe("DOM venue spread", () => {
  it("compares full equal-width price bands and excludes shallow snapshots", () => {
    const full=book(0,[[99.99,2],[99.8,999]],[[100.01,1],[100.2,999]]);
    const shallow=book(1,[[99.99,100]],[[100.01,1]]);
    const result=depthImbalance(new Map([[0,full],[1,shallow]]),[true,true]);
    expect(result.venues).toBe(1);
    expect(result.bid).toBeCloseTo(199.98);
    expect(result.ask).toBeCloseTo(100.01);
    expect(result.imbalance).toBeCloseTo((199.98-100.01)/(199.98+100.01));
    expect(depthImbalance(new Map([[1,shallow]]),[true,true]).imbalance).toBeNull();
  });
  it("keeps the tightest spread within one venue while exposing cross-venue overlap", () => {
    const books = new Map<number, WireBook>([
      [0, book(0, [[100, 2]], [[101, 3]])],
      [1, book(1, [[102, 1]], [[103, 4]])],
    ]);
    expect(summarizeDomBooks(books, [true, true])).toEqual({
      bestBid: 102,
      bestAsk: 101,
      minBid: 100,
      maxAsk: 103,
      tightestVenueSpread: 1,
      crossVenue: true,
    });
  });

  it("honors venue filters and skips malformed levels", () => {
    const books = new Map<number, WireBook>([
      [0, book(0, [[100, 0]], [[Number.NaN, 1]])],
      [1, book(1, [[99, 2]], [[101, 2]])],
    ]);
    expect(summarizeDomBooks(books, [true, false])).toEqual({
      bestBid: null,
      bestAsk: null,
      minBid: null,
      maxAsk: null,
      tightestVenueSpread: null,
      crossVenue: false,
    });
  });
});
