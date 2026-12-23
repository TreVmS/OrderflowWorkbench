import type { WireBook } from "./wire";

export const DOM_BOOK_MAX_AGE_MS = 5_000;
export const DOM_BOOK_FUTURE_SKEW_MS = 1_000;

export function isDomBookFresh(book: WireBook, now: number): boolean {
  if (!Number.isFinite(book.ts) || !Number.isFinite(now)) return false;
  const age = now - book.ts;
  return age >= -DOM_BOOK_FUTURE_SKEW_MS && age <= DOM_BOOK_MAX_AGE_MS;
}

export type DomBookSummary = {
  bestBid: number | null;
  bestAsk: number | null;
  minBid: number | null;
  maxAsk: number | null;
  tightestVenueSpread: number | null;
  crossVenue: boolean;
};

/** Same price band on every venue; quote notional avoids tick-size-dependent ratios. */
export function depthImbalance(books: Iterable<readonly [number, WireBook]>, venueMask: boolean[], bandBps = 10) {
  let bid=0,ask=0,venues=0;
  for(const [vi,book] of books) {
    if(venueMask[vi]===false)continue;
    const bids=book.bids.filter(([p,q])=>Number.isFinite(p)&&p>0&&Number.isFinite(q)&&q>0);
    const asks=book.asks.filter(([p,q])=>Number.isFinite(p)&&p>0&&Number.isFinite(q)&&q>0);
    if(!bids.length||!asks.length)continue;
    const b=Math.max(...bids.map(([p])=>p)),a=Math.min(...asks.map(([p])=>p));
    if(a<b)continue;
    const mid=(a+b)/2,low=mid*(1-bandBps/10000),high=mid*(1+bandBps/10000);
    // Shallow snapshots do not establish the requested full-band depth.
    if(Math.min(...bids.map(([p])=>p))>low||Math.max(...asks.map(([p])=>p))<high)continue;
    bid+=bids.reduce((s,[p,q])=>s+(p>=low&&p<=mid?p*q:0),0);
    ask+=asks.reduce((s,[p,q])=>s+(p<=high&&p>=mid?p*q:0),0);venues++;
  }
  return {bid,ask,venues,imbalance:bid+ask>0?(bid-ask)/(bid+ask):null};
}

/** Aggregate ladder bounds while keeping each venue's quoted spread separate. */
export function summarizeDomBooks(
  books: Iterable<readonly [number, WireBook]>,
  venueMask: boolean[],
): DomBookSummary {
  let bestBid: number | null = null;
  let bestAsk: number | null = null;
  let minBid: number | null = null;
  let maxAsk: number | null = null;
  let tightestVenueSpread: number | null = null;

  for (const [venue, book] of books) {
    if (venueMask[venue] === false) continue;
    let venueBid: number | null = null;
    let venueAsk: number | null = null;
    for (const [price, quantity] of book.bids) {
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(quantity) || quantity <= 0) continue;
      if (bestBid == null || price > bestBid) bestBid = price;
      if (minBid == null || price < minBid) minBid = price;
      if (venueBid == null || price > venueBid) venueBid = price;
    }
    for (const [price, quantity] of book.asks) {
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(quantity) || quantity <= 0) continue;
      if (bestAsk == null || price < bestAsk) bestAsk = price;
      if (maxAsk == null || price > maxAsk) maxAsk = price;
      if (venueAsk == null || price < venueAsk) venueAsk = price;
    }
    if (venueBid != null && venueAsk != null && venueAsk >= venueBid) {
      const spread = venueAsk - venueBid;
      if (tightestVenueSpread == null || spread < tightestVenueSpread) tightestVenueSpread = spread;
    }
  }

  return {
    bestBid,
    bestAsk,
    minBid,
    maxAsk,
    tightestVenueSpread,
    crossVenue: bestBid != null && bestAsk != null && bestAsk < bestBid,
  };
}
