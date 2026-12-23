import type { WireLevel } from "./wire";

type Level = { q: number; t: number };

/**
 * Order book rebuilt from venue deltas.
 *
 * Feed's stored books keep levels the venue already dropped (they sit
 * on the wrong side of the market), so every update is followed by an
 * uncross pass: while best bid ≥ best ask, the level updated longest ago
 * is discarded. Levels seeded from a snapshot carry `t = 0` and therefore
 * always lose to live deltas.
 */
export class LocalBook {
  private bids = new Map<number, Level>();
  private asks = new Map<number, Level>();
  lastTs = 0;
  uncrossed = 0;

  /** Beyond the safety envelope do not publish a misleading "full" partial book. */
  overCapacity = false;
  correctedSinceSnapshot = 0;
  private updateOrder = 0;
  constructor(private readonly maxLevels = 8192) {}
  get bidCount() { return this.bids.size; }
  get askCount() { return this.asks.size; }

  clear(): void {
    this.bids.clear();
    this.asks.clear();
    this.lastTs = this.updateOrder = this.correctedSinceSnapshot = 0;
    this.overCapacity = false;
  }

  get size(): number {
    return this.bids.size + this.asks.size;
  }

  seed(bids: WireLevel[], asks: WireLevel[]): void {
    this.clear();
    for (const [p, q] of bids) if (q > 0) this.bids.set(p, { q, t: 0 });
    for (const [p, q] of asks) if (q > 0) this.asks.set(p, { q, t: 0 });
    this.checkCapacity();
    this.uncross();
  }

  /** Apply one venue message. `replace` resets the book (venue snapshot). */
  apply(bids: WireLevel[], asks: WireLevel[], ts: number, replace = false): void {
    if (replace) this.clear();
    if (this.overCapacity) return;
    const t = ++this.updateOrder;
    this.lastTs = ts;
    for (const [p, q] of bids) {
      if (q > 0) this.bids.set(p, { q, t });
      else this.bids.delete(p);
    }
    for (const [p, q] of asks) {
      if (q > 0) this.asks.set(p, { q, t });
      else this.asks.delete(p);
    }
    this.checkCapacity();
    this.uncross();
  }

  bestBid(): number | null {
    let best: number | null = null;
    for (const p of this.bids.keys()) if (best === null || p > best) best = p;
    return best;
  }

  bestAsk(): number | null {
    let best: number | null = null;
    for (const p of this.asks.keys()) if (best === null || p < best) best = p;
    return best;
  }

  private uncross(): void {
    const firstBid=this.bestBid(),firstAsk=this.bestAsk();
    if(firstBid==null || firstAsk==null || firstBid<firstAsk)return;
    // Sort once only on a self-cross. Re-scanning both maps after each removed quote was quadratic.
    const bids=[...this.bids.keys()].sort((a,b)=>b-a),asks=[...this.asks.keys()].sort((a,b)=>a-b);
    let bi=0,ai=0;
    while(bi<bids.length && ai<asks.length && bids[bi]>=asks[ai]){
      const bid=bids[bi],ask=asks[ai];
      if(this.bids.get(bid)!.t<=this.asks.get(ask)!.t){this.bids.delete(bid);bi++;}
      else{this.asks.delete(ask);ai++;}
      this.uncrossed++;this.correctedSinceSnapshot++;
    }
  }

  private checkCapacity(): void {
    if (this.bids.size <= this.maxLevels && this.asks.size <= this.maxLevels) return;
    this.bids.clear(); this.asks.clear(); this.overCapacity = true;
  }

  /** Best-first levels, sizes multiplied by `mult`. */
  top(depth: number, mult = 1): { bids: WireLevel[]; asks: WireLevel[] } {
    const bids = [...this.bids.entries()]
      .sort((a, b) => b[0] - a[0])
      .slice(0, depth)
      .map(([p, l]) => [p, l.q * mult] as WireLevel);
    const asks = [...this.asks.entries()]
      .sort((a, b) => a[0] - b[0])
      .slice(0, depth)
      .map(([p, l]) => [p, l.q * mult] as WireLevel);
    return { bids, asks };
  }
}
