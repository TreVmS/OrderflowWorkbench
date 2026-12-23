/**
 * Footprint engine.
 *
 * Data is kept at the finest resolution available — one minute × one base
 * price step × one venue — so timeframe, row size and venue filter can
 * change instantly without refetching. Closed minutes replace totals only.
 * The session retains its own observed price levels and prints.
 */
import type { FootprintHistory, VenueInfo, WireBar, WireLiquidation, WireTrade } from "./wire";

export const MINUTE_MS = 60_000;

export type SharedMinuteGapSummary = { minutes: number; gaps: number; longestMinutes: number };

/** Count only empty minute runs bracketed by stored market activity on both sides. */
export function summarizeSharedMinuteGaps(
  present: ReadonlySet<number>,
  fromT: number,
  toT: number,
): SharedMinuteGapSummary {
  const empty = { minutes: 0, gaps: 0, longestMinutes: 0 };
  if (!Number.isFinite(fromT) || !Number.isFinite(toT) || fromT >= toT) return empty;
  const first = Math.floor(fromT / MINUTE_MS) * MINUTE_MS;
  const last = Math.floor(toT / MINUTE_MS) * MINUTE_MS;
  let seenActivity = false;
  let run = 0;
  const summary = { ...empty };
  for (let minute = first; minute <= last; minute += MINUTE_MS) {
    if (present.has(minute)) {
      if (run > 0 && seenActivity) {
        summary.minutes += run;
        summary.gaps++;
        summary.longestMinutes = Math.max(summary.longestMinutes, run);
      }
      run = 0;
      seenActivity = true;
    } else if (seenActivity) {
      run++;
    }
  }
  return summary;
}

/** Postgres `round(double precision)` → rint(): exact .5 goes to the even integer. */
export function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

export type FootprintSettings = {
  tfMinutes: number;
  /** Display row = rowMult × base step. */
  rowMult: number;
  venueMask: boolean[];
  imbalanceRatio: number;
  /** Minimum aggressor qty for a cell to count as an imbalance (0 = auto). */
  imbalanceMinQty: number;
  stackedMin: number;
  absorptionMult: number;
  /** Minimum minority-side share at the extreme for an unfinished auction. */
  unfinishedMinShare: number;
  valueAreaPct: number;
  /** Individual trades at or above this base qty are plotted as bubbles (0 = auto). */
  bigTradeQty: number;
};

export const DEFAULT_FOOTPRINT_SETTINGS: FootprintSettings = {
  tfMinutes: 1,
  rowMult: 1,
  venueMask: [],
  imbalanceRatio: 3,
  imbalanceMinQty: 0,
  stackedMin: 3,
  absorptionMult: 1.8,
  unfinishedMinShare: 0.08,
  valueAreaPct: 0.7,
  bigTradeQty: 0,
};

type MinuteCell = { b: number; s: number; n: number };
type Ohlc = { o: number; h: number; l: number; c: number; oT: number; cT: number };

type MinuteVenue = {
  cells: Map<number, MinuteCell>;
  /** Durable totals for a closed minute, including any unobserved price levels. */
  sum: MinuteCell | null;
  ohlc: Ohlc | null;
  delta: number;
  minRun: number;
  maxRun: number;
};

export type FpCell = {
  /** Display level index; price = level × rowStep. */
  level: number;
  price: number;
  buy: number;
  sell: number;
  trades: number;
  /** Aggressive buying beats sellers one level lower by imbalanceRatio. */
  buyImb: boolean;
  sellImb: boolean;
  absorption: 0 | 1 | -1;
};

export type FpBar = {
  t: number;
  tEnd: number;
  cells: FpCell[];
  /** level → index into cells */
  byLevel: Map<number, number>;
  hiLevel: number;
  loLevel: number;
  open: number | null;
  high: number;
  low: number;
  close: number | null;
  buy: number;
  sell: number;
  volume: number;
  delta: number;
  maxDelta: number;
  minDelta: number;
  trades: number;
  cvd: number;
  pocLevel: number;
  vahLevel: number;
  valLevel: number;
  maxCellVolume: number;
  maxCellSide: number;
  stacked: StackedRun[];
  unfinishedHigh: boolean;
  unfinishedLow: boolean;
  divergence: 0 | 1 | -1;
  live: boolean;
  /** No price levels: durable minute totals exist, but detailed bins may be absent at any age. */
  summaryOnly?: boolean;
  /** Share of represented volume; includes live prints in the denominator when durable minutes are missing. Not a feed-coverage estimate. */
  levelCoverage?: number;
  /** Independent closed-minute observations for this exact bar and venue mask.
   * A real percentage is published only if *all* slots reconcile to this source. */
  priceDetail?: {known:number;expected:number;share:number|null;conflict:boolean};
  updatedAt: number;
};

export type StackedRun = { side: 1 | -1; loLevel: number; hiLevel: number };

export type ImbalanceZone = StackedRun & {
  t: number;
  loPrice: number;
  hiPrice: number;
  /** Bar start where price traded back through the zone, or null while intact. */
  endT: number | null;
};

export type TapeTrade = { id: number; ts: number; price: number; qty: number; side: 1 | -1; venue: number; big: boolean };

export type BigTrade = { ts: number; price: number; qty: number; side: 1 | -1; /** fills merged into this print (a sweep of the book is one print) */ fills?: number };

export type Liquidation = { ts: number; price: number; qty: number; side: 1 | -1; venue: number; priceKind: "bankruptcy" | "order" | "unknown" };

export type ProfileLevel = { level: number; price: number; buy: number; sell: number };

export type VolumeProfile = {
  levels: ProfileLevel[];
  pocLevel: number | null;
  vahLevel: number | null;
  valLevel: number | null;
  maxVolume: number;
  total: number;
};

export class FootprintEngine {
  readonly venues: VenueInfo[];
  readonly baseStep: number;
  settings: FootprintSettings;
  /** minute → venue → data */
  private minutes = new Map<number, (MinuteVenue | undefined)[]>();
  private cutoff = Number.NEGATIVE_INFINITY;
  private loaded = false;
  private buffered: WireTrade[] = [];
  private barCache = new Map<number, FpBar>();
  private dirty = new Set<number>();
  private allDirty = true;
  private barList: FpBar[] = [];
  private recentSizes: number[] = [];
  private sortedRecentSizes: number[] = [];
  private zonesCache: { version: number; value: ImbalanceZone[] } | null = null;
  private nakedPocsCache: { version: number; value: { t: number; level: number; price: number }[] } | null = null;
  private tapeSeq = 0;
  readonly tape: TapeTrade[] = [];
  readonly bigTrades: BigTrade[] = [];
  readonly liquidations: Liquidation[] = [];
  lastPrice: number | null = null;
  lastTradeTs = 0;
  /** Bumped on every visible change; renderers compare against it. */
  version = 0;
  historyFrom = 0;
  historyTo = 0;

  constructor(venues: VenueInfo[], baseStep: number, settings: Partial<FootprintSettings> = {}) {
    this.venues = venues;
    this.baseStep = baseStep;
    this.settings = {
      ...DEFAULT_FOOTPRINT_SETTINGS,
      venueMask: venues.map(() => true),
      ...settings,
    };
    if (this.settings.venueMask.length !== venues.length) this.settings.venueMask = venues.map(() => true);
  }

  get rowStep(): number {
    return this.baseStep * this.settings.rowMult;
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  baseIndex(price: number): number {
    return roundHalfEven(price / this.baseStep);
  }

  levelOfBase(baseIdx: number): number {
    return Math.floor(baseIdx / this.settings.rowMult);
  }

  levelOfPrice(price: number): number {
    return this.levelOfBase(this.baseIndex(price));
  }

  priceOfLevel(level: number): number {
    return Number((level * this.rowStep).toPrecision(12));
  }

  setSettings(patch: Partial<FootprintSettings>): void {
    const prev = this.settings;
    this.settings = { ...prev, ...patch };
    if (this.settings.venueMask.length !== this.venues.length) this.settings.venueMask = this.venues.map(() => true);
    if (patch.venueMask && this.settings.venueMask.some((on, i) => on !== prev.venueMask[i])) {
      this.tape.length=0; this.bigTrades.length=0;
      this.lastPrice=null; this.lastTradeTs=0;
      for(const row of this.minutes.values()) row.forEach((mv,vi)=>{
        if(this.settings.venueMask[vi]!==false&&mv?.ohlc&&mv.ohlc.cT>=this.lastTradeTs){this.lastTradeTs=mv.ohlc.cT;this.lastPrice=mv.ohlc.c;}
      });
    }
    this.allDirty = true;
    if (patch.venueMask || patch.bigTradeQty !== undefined) this.rebuildTapeFlags();
    this.version++;
  }

  private minuteVenue(minute: number, vi: number): MinuteVenue {
    let row = this.minutes.get(minute);
    if (!row) {
      row = [];
      this.minutes.set(minute, row);
    }
    let mv = row[vi];
    if (!mv) {
      mv = { cells: new Map(), sum: null, ohlc: null, delta: 0, minRun: 0, maxRun: 0 };
      row[vi] = mv;
    }
    return mv;
  }

  private barStart(ts: number): number {
    const tf = this.settings.tfMinutes * MINUTE_MS;
    return Math.floor(ts / tf) * tf;
  }

  /** Replace everything with a fresh history snapshot; later `addTrades` continue after `h.to`. */
  loadHistory(h: FootprintHistory): void {
    this.minutes.clear();
    this.barCache.clear();
    this.recentSizes.length = 0;
    this.sortedRecentSizes.length = 0;
    this.tape.length = 0;
    this.bigTrades.length = 0;
    this.lastPrice = null;
    this.lastTradeTs = 0;
    this.historyFrom = h.from;
    this.historyTo = h.to;
    for (const [m, price, buy, sell, trades, vi] of h.rows) {
      const mv = this.minuteVenue(m, vi);
      const idx = Math.round(price / this.baseStep);
      const cell = mv.cells.get(idx);
      if (cell) {
        cell.b += buy;
        cell.s += sell;
        cell.n += trades;
      } else {
        mv.cells.set(idx, { b: buy, s: sell, n: trades });
      }
      mv.delta += buy - sell;
    }
    for (const row of this.minutes.values()) {
      for (const mv of row) {
        if (!mv) continue;
        mv.minRun = Math.min(0, mv.delta);
        mv.maxRun = Math.max(0, mv.delta);
      }
    }
    // Hub candles may already contain trades past cutoff; re-applying them below is idempotent
    // for high/low and ordered by timestamp for close.
    for (const [m, vi, o, hi, lo, c, oT, cT] of h.ohlc) {
      if (m > h.to) continue;
      this.minuteVenue(m, vi).ohlc = { o, h: hi, l: lo, c, oT, cT };
    }
    for (const [m, vi, o, hi, lo, c, buy, sell, n] of h.bars ?? []) {
      const mv = this.minuteVenue(m, vi);
      // An open durable candle may already include trades after this snapshot's
      // cutoff. Only closed totals can reconcile cells without double counting live.
      if (m + MINUTE_MS - 1 > h.to) continue;
      mv.sum = { b: buy, s: sell, n };
      mv.delta = buy - sell;
      mv.minRun = Math.min(0, mv.delta);
      mv.maxRun = Math.max(0, mv.delta);
      mv.ohlc = { o, h: hi, l: lo, c, oT: m, cT: m + MINUTE_MS - 1 };
    }
    this.liquidations.length = 0;
    for (const [ts, price, qty, side, venue, kind] of h.liquidations ?? []) this.liquidations.push({ ts, price, qty, side, venue, priceKind: kind ?? (this.venues[venue]?.exchange === "bybit" ? "bankruptcy" : "unknown") });
    this.cutoff = h.to;
    this.loaded = true;
    this.allDirty = true;
    const pending = this.buffered;
    this.buffered = [];
    this.addTrades(pending);
    this.version++;
  }

  /** Reconcile delayed totals in place. Replacing the engine would lose the
   * observed session, its tape and any book overlays when an older page lands. */
  applyClosedMinutes(bars: WireBar[], endExclusive: number): void {
    for (const [m, vi, o, h, l, c, buy, sell, n] of bars) {
      if (m + MINUTE_MS > endExclusive || !this.venues[vi]) continue;
      const mv = this.minuteVenue(m, vi);
      mv.sum = { b: buy, s: sell, n };
      mv.delta = buy - sell;
      mv.minRun = Math.min(mv.minRun, mv.delta);
      mv.maxRun = Math.max(mv.maxRun, mv.delta);
      mv.ohlc = { o, h, l, c, oT: m, cT: m + MINUTE_MS - 1 };
      this.historyFrom = Math.min(this.historyFrom, m);
      this.historyTo = Math.max(this.historyTo, m + MINUTE_MS - 1);
      this.dirty.add(this.barStart(m));
    }
    if (bars.length) this.version++;
  }

  addTrades(trades: WireTrade[]): void {
    if (!trades.length) return;
    if (!this.loaded) {
      this.buffered.push(...trades);
      if (this.buffered.length > 200_000) this.buffered.splice(0, this.buffered.length - 200_000);
      return;
    }
    let changed = false;
    for (const t of trades) {
      const [ts, price, qty, side, vi] = t;
      if (!Number.isFinite(ts) || !Number.isFinite(price) || price <= 0 || !Number.isFinite(qty) || qty <= 0 ||
          !Number.isInteger(vi) || vi < 0 || vi >= this.venues.length || (side !== 1 && side !== -1) || ts <= this.cutoff) continue;
      const minute = Math.floor(ts / MINUTE_MS) * MINUTE_MS;
      const mv = this.minuteVenue(minute, vi);
      if (mv.sum) continue; // The closed aggregate already accounts for late prints.
      const idx = this.baseIndex(price);
      const cell = mv.cells.get(idx);
      const buy = side === 1 ? qty : 0;
      const sell = side === -1 ? qty : 0;
      if (cell) {
        cell.b += buy;
        cell.s += sell;
        cell.n += 1;
      } else {
        mv.cells.set(idx, { b: buy, s: sell, n: 1 });
      }
      mv.delta += buy - sell;
      if (mv.delta < mv.minRun) mv.minRun = mv.delta;
      if (mv.delta > mv.maxRun) mv.maxRun = mv.delta;
      const o = mv.ohlc;
      if (!o) {
        // Only a minute that started after cutoff is fully observed live.
        if (minute > this.cutoff) mv.ohlc = { o: price, h: price, l: price, c: price, oT: ts, cT: ts };
      } else {
        if (ts < o.oT) { o.oT = ts; o.o = price; }
        if (price > o.h) o.h = price;
        if (price < o.l) o.l = price;
        if (ts >= o.cT) {
          o.cT = ts;
          o.c = price;
        }
      }
      this.rememberRecentSize(qty);
      const enabled = this.settings.venueMask[vi] !== false;
      if (enabled) {
        const big = qty >= this.bigThreshold();
        this.tape.push({ id: ++this.tapeSeq, ts, price, qty, side, venue: vi, big });
        if (big) this.pushBig(ts, price, qty, side);
        if (ts >= this.lastTradeTs) {
          this.lastTradeTs = ts;
          this.lastPrice = price;
        }
      }
      this.dirty.add(this.barStart(ts));
      changed = true;
    }
    if (this.tape.length > 600) this.tape.splice(0, this.tape.length - 400);
    if (this.bigTrades.length > 3000) this.bigTrades.splice(0, this.bigTrades.length - 2000);
    if (changed) this.version++;
  }

  addLiquidations(list: WireLiquidation[]): void {
    if (!list.length) return;
    for (const [ts, price, qty, side, venue, kind] of list) this.liquidations.push({ ts, price, qty, side, venue, priceKind: kind ?? (this.venues[venue]?.exchange === "bybit" ? "bankruptcy" : "unknown") });
    if (this.liquidations.length > 5000) this.liquidations.splice(0, this.liquidations.length - 4000);
    this.version++;
  }

  /** Fills of one sweep arrive as many prints within a moment; they are one large print, priced at the volume-weighted level. */
  private pushBig(ts: number, price: number, qty: number, side: 1 | -1): void {
    const last = this.bigTrades[this.bigTrades.length - 1];
    if (last && last.side === side && ts - last.ts <= 1000 && ts >= last.ts && Math.abs(price - last.price) <= last.price * 0.001) {
      const total = last.qty + qty;
      last.price = (last.price * last.qty + price * qty) / total;
      last.qty = total;
      last.ts = ts;
      last.fills = (last.fills ?? 1) + 1;
      return;
    }
    this.bigTrades.push({ ts, price, qty, side, fills: 1 });
  }

  private rememberRecentSize(qty: number): void {
    this.recentSizes.push(qty);
    let lo = 0;
    let hi = this.sortedRecentSizes.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.sortedRecentSizes[mid] < qty) lo = mid + 1;
      else hi = mid;
    }
    this.sortedRecentSizes.splice(lo, 0, qty);
    if (this.recentSizes.length > 5000) {
      this.recentSizes.splice(0, 2500);
      this.sortedRecentSizes = [...this.recentSizes].sort((a, b) => a - b);
    }
  }

  private bigThreshold(): number {
    if (this.settings.bigTradeQty > 0) return this.settings.bigTradeQty;
    const n = this.sortedRecentSizes.length;
    if (n < 500) return Number.POSITIVE_INFINITY;
    // About one print in a thousand, and never less than ten times the typical print: a "large" print has to stand out.
    const typical = this.sortedRecentSizes[Math.floor(0.5 * (n - 1))];
    return Math.max(this.sortedRecentSizes[Math.floor(0.999 * (n - 1))], typical * 10);
  }

  private rebuildTapeFlags(): void {
    const th = this.bigThreshold();
    for (const t of this.tape) t.big = t.qty >= th;
  }

  /** Bars in time order, rebuilt lazily for the minutes that changed. */
  bars(): FpBar[] {
    const rebuildAll = this.allDirty;
    if (this.allDirty) {
      this.barCache.clear();
      this.dirty.clear();
      this.barList = [];
      const starts = new Set<number>();
      for (const m of this.minutes.keys()) starts.add(this.barStart(m));
      for (const t of starts) this.dirty.add(t);
      this.allDirty = false;
    }
    if (!this.dirty.size) return this.barList;
    const fullSort = rebuildAll || this.dirty.size > 128 || !this.barList.length;
    let from = fullSort ? 0 : this.barList.length;
    for (const t of this.dirty) {
      const bar = this.buildBar(t);
      if (bar) this.barCache.set(t, bar);
      else this.barCache.delete(t);
      if (fullSort) continue;
      let lo = 0;
      let hi = this.barList.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (this.barList[mid].t < t) lo = mid + 1;
        else hi = mid;
      }
      if (lo < this.barList.length && this.barList[lo].t === t) {
        if (bar) this.barList[lo] = bar;
        else this.barList.splice(lo, 1);
      } else if (bar) {
        this.barList.splice(lo, 0, bar);
      }
      from = Math.min(from, Math.max(0, lo - 1));
    }
    this.dirty.clear();
    if (fullSort) this.barList = [...this.barCache.values()].sort((a, b) => a.t - b.t);
    let cvd = from ? this.barList[from - 1].cvd : 0;
    for (let i = from; i < this.barList.length; i++) {
      const bar = this.barList[i];
      cvd += bar.delta;
      bar.cvd = cvd;
      bar.live = this.lastTradeTs >= bar.t && this.lastTradeTs < bar.tEnd;
    }
    return this.barList;
  }

  private buildBar(t: number): FpBar | null {
    const s = this.settings;
    const tf = s.tfMinutes * MINUTE_MS;
    const cells = new Map<number, { b: number; s: number; n: number }>();
    let open: Ohlc | null = null;
    let close: Ohlc | null = null;
    let firstMinuteOhlc = true;
    let lastMinuteOhlc = true;
    let allOhlc = true;
    let hiPx = Number.NEGATIVE_INFINITY;
    let loPx = Number.POSITIVE_INFINITY;
    let run = 0;
    let minDelta = 0;
    let maxDelta = 0;
    let any = false, knownSlots=0, conflict=false;
    const expectedSlots=s.tfMinutes*s.venueMask.filter(Boolean).length;
    let firstMinuteSeen = -1;
    const sum: MinuteCell = { b: 0, s: 0, n: 0 };
    let lastMinuteSeen = -1;
    for (let m = t; m < t + tf; m += MINUTE_MS) {
      const row = this.minutes.get(m);
      if (!row) continue;
      let minuteHasData = false;
      let minuteHasOhlc = true;
      let mDelta = 0;
      let mMin = 0;
      let mMax = 0;
      row.forEach((mv, vi) => {
        if (!mv || s.venueMask[vi] === false || (mv.cells.size === 0 && !mv.sum)) return;
        minuteHasData = true;let observedBuy=0,observedSell=0;
        if (mv.sum) {
          sum.b += mv.sum.b;
          sum.s += mv.sum.s;
          sum.n += mv.sum.n;knownSlots++;
        }
        for (const [idx, c] of mv.cells) {
          if (!mv.sum) { sum.b += c.b; sum.s += c.s; sum.n += c.n; }
          else {observedBuy+=c.b;observedSell+=c.s;}
          const level = this.levelOfBase(idx);
          const acc = cells.get(level);
          if (acc) {
            acc.b += c.b;
            acc.s += c.s;
            acc.n += c.n;
          } else {
            cells.set(level, { b: c.b, s: c.s, n: c.n });
          }
        }
        if(mv.sum){
          // Tolerate only float arithmetic error. An excess of observed fills
          // over the closed source amount is not a genuine 100% reading.
          const over=(received:number,stored:number)=>received>stored+1e-10*Math.max(1,received,stored);
          if(over(observedBuy,mv.sum.b)||over(observedSell,mv.sum.s))conflict=true;
        }
        mDelta += mv.delta;
        mMin += mv.minRun;
        mMax += mv.maxRun;
        const o = mv.ohlc;
        if (!o) {
          minuteHasOhlc = false;
          return;
        }
        if (o.h > hiPx) hiPx = o.h;
        if (o.l < loPx) loPx = o.l;
        if (!open || o.oT < open.oT) open = o;
        if (!close || o.cT > close.cT) close = o;
      });
      if (!minuteHasData) continue;
      any = true;
      if (!minuteHasOhlc) allOhlc = false;
      if (firstMinuteSeen < 0) {
        firstMinuteSeen = m;
        firstMinuteOhlc = minuteHasOhlc;
      }
      lastMinuteSeen = m;
      lastMinuteOhlc = minuteHasOhlc;
      minDelta = Math.min(minDelta, run + mMin);
      maxDelta = Math.max(maxDelta, run + mMax);
      run += mDelta;
    }
    if (!any) return null;
    if (!cells.size) return this.summaryBar(t, tf, sum, open, close, hiPx, loPx, minDelta, maxDelta);

    const levels = [...cells.keys()].sort((a, b) => b - a);
    const hiLevel = levels[0];
    const loLevel = levels[levels.length - 1];
    let buy = 0;
    let sell = 0;
    let trades = 0;
    let pocLevel = hiLevel;
    let pocVol = -1;
    let maxCellSide = 0;
    for (const lv of levels) {
      const c = cells.get(lv)!;
      buy += c.b;
      sell += c.s;
      trades += c.n;
      const v = c.b + c.s;
      if (v > pocVol) {
        pocVol = v;
        pocLevel = lv;
      }
      maxCellSide = Math.max(maxCellSide, c.b, c.s);
    }
    const detailVolume = buy + sell;
    buy = sum.b;
    sell = sum.s;
    trades = sum.n;
    const volume = buy + sell;
    const levelCoverage = volume > 0 ? Math.min(1, detailVolume / volume) : 0;
    const minQty = s.imbalanceMinQty > 0 ? s.imbalanceMinQty : (detailVolume / levels.length) * 0.25;

    const fpCells: FpCell[] = levels.map((lv) => {
      const c = cells.get(lv)!;
      const below = cells.get(lv - 1);
      const above = cells.get(lv + 1);
      const buyImb = c.b > 0 && c.b >= minQty && c.b >= s.imbalanceRatio * (below?.s ?? 0);
      const sellImb = c.s > 0 && c.s >= minQty && c.s >= s.imbalanceRatio * (above?.b ?? 0);
      return {
        level: lv,
        price: this.priceOfLevel(lv),
        buy: c.b,
        sell: c.s,
        trades: c.n,
        buyImb: buyImb && lv !== loLevel,
        sellImb: sellImb && lv !== hiLevel,
        absorption: 0,
      };
    });
    const byLevel = new Map<number, number>();
    fpCells.forEach((c, i) => byLevel.set(c.level, i));

    const stacked = stackedRuns(fpCells, s.stackedMin);
    const [valLevel, vahLevel] = valueArea(fpCells, pocLevel, s.valueAreaPct);

    const openPx = firstMinuteOhlc && open ? (open as Ohlc).o : null;
    const closePx = lastMinuteOhlc && close ? (close as Ohlc).c : null;
    const high = Number.isFinite(hiPx) && allOhlc ? hiPx : this.priceOfLevel(hiLevel);
    const low = Number.isFinite(loPx) && allOhlc ? loPx : this.priceOfLevel(loLevel);

    // Absorption compares observed levels only; missing bins must not create a signal.
    if (!conflict && levelCoverage >= .9) markAbsorption(fpCells, closePx, this.levelOfPrice.bind(this), hiLevel, loLevel, s.absorptionMult, detailVolume / levels.length);

    const hiCell = fpCells[0];
    const loCell = fpCells[fpCells.length - 1];
    const delta = buy - sell;
    let divergence: 0 | 1 | -1 = 0;
    if (openPx !== null && closePx !== null) {
      if (closePx > openPx && delta < 0) divergence = -1;
      else if (closePx < openPx && delta > 0) divergence = 1;
    }
    const now = Date.now();
    return {
      t,
      tEnd: t + tf,
      cells: fpCells,
      levelCoverage,
      priceDetail:{known:knownSlots,expected:expectedSlots,share:!conflict&&knownSlots===expectedSlots&&knownSlots>0&&volume>0?levelCoverage:null,conflict},
      byLevel,
      hiLevel,
      loLevel,
      open: openPx,
      high,
      low,
      close: closePx,
      buy,
      sell,
      volume,
      delta,
      maxDelta,
      minDelta,
      trades,
      cvd: 0,
      pocLevel,
      vahLevel,
      valLevel,
      maxCellVolume: pocVol,
      maxCellSide,
      stacked,
      unfinishedHigh: fpCells.length > 1 && Math.min(hiCell.buy, hiCell.sell) >= (hiCell.buy + hiCell.sell) * s.unfinishedMinShare && Math.min(hiCell.buy, hiCell.sell) > 0,
      unfinishedLow: fpCells.length > 1 && Math.min(loCell.buy, loCell.sell) >= (loCell.buy + loCell.sell) * s.unfinishedMinShare && Math.min(loCell.buy, loCell.sell) > 0,
      divergence,
      live: false,
      updatedAt: now,
    };
  }

  /** Bar known only from minute totals: candle and stats, no price levels. */
  private summaryBar(
    t: number,
    tf: number,
    sum: MinuteCell,
    open: Ohlc | null,
    close: Ohlc | null,
    hiPx: number,
    loPx: number,
    minDelta: number,
    maxDelta: number,
  ): FpBar | null {
    if (!open || !close || !Number.isFinite(hiPx) || !Number.isFinite(loPx)) return null;
    const delta = sum.b - sum.s;
    const o = (open as Ohlc).o;
    const c = (close as Ohlc).c;
    return {
      t,
      tEnd: t + tf,
      cells: [],
      byLevel: new Map(),
      hiLevel: this.levelOfPrice(hiPx),
      loLevel: this.levelOfPrice(loPx),
      open: o,
      high: hiPx,
      low: loPx,
      close: c,
      buy: sum.b,
      sell: sum.s,
      volume: sum.b + sum.s,
      delta,
      maxDelta,
      minDelta,
      trades: sum.n,
      cvd: 0,
      pocLevel: Number.NaN,
      vahLevel: Number.NaN,
      valLevel: Number.NaN,
      maxCellVolume: 0,
      maxCellSide: 0,
      stacked: [],
      unfinishedHigh: false,
      unfinishedLow: false,
      divergence: c > o && delta < 0 ? -1 : c < o && delta > 0 ? 1 : 0,
      live: false,
      summaryOnly: true,
      updatedAt: Date.now(),
    };
  }

  /** Base-coin volume per venue across everything loaded (ignores the venue filter). */
  venueVolumes(): number[] {
    const out = this.venues.map(() => 0);
    for (const row of this.minutes.values()) {
      row.forEach((mv, vi) => {
        if (!mv) return;
        if (mv.sum) out[vi] += mv.sum.b + mv.sum.s;
        else for (const c of mv.cells.values()) out[vi] += c.b + c.s;
      });
    }
    return out;
  }

  /** Confirmed all-venue empty minute runs within the loaded rolling window. */
  sharedEmptyMinuteGaps(fromT: number, toT: number): SharedMinuteGapSummary {
    if (!Number.isFinite(fromT) || !Number.isFinite(toT) || fromT >= toT) {
      return { minutes: 0, gaps: 0, longestMinutes: 0 };
    }
    const first = Math.floor(fromT / MINUTE_MS) * MINUTE_MS;
    const last = Math.floor(toT / MINUTE_MS) * MINUTE_MS;
    const present = new Set<number>();
    for (let minute = first; minute <= last; minute += MINUTE_MS) {
      const venues = this.minutes.get(minute);
      if (venues?.some((venue) => !!venue && (venue.cells.size > 0 || (venue.sum?.n ?? 0) > 0 || venue.ohlc != null))) {
        present.add(minute);
      }
    }
    return summarizeSharedMinuteGaps(present, first, last + MINUTE_MS);
  }

  /** Count venue/minute slots with reported volume but no detailed price cells. */
  missingPriceLevelSlots(fromT: number, toT: number): number {
    let missing = 0;
    const first = Math.floor(fromT / MINUTE_MS) * MINUTE_MS;
    const last = Math.floor(toT / MINUTE_MS) * MINUTE_MS;
    for (let minute = first; minute <= last; minute += MINUTE_MS) {
      const venues = this.minutes.get(minute);
      if (!venues) continue;
      for (const venue of venues) {
        if (venue?.sum && venue.sum.n > 0 && venue.cells.size === 0) missing++;
      }
    }
    return missing;
  }

  /** Volume profile across bars whose start lies in [fromT, toT]. */
  profile(fromT: number, toT: number): VolumeProfile {
    const acc = new Map<number, { b: number; s: number }>();
    for (const bar of this.bars()) {
      if (bar.t < fromT || bar.t > toT) continue;
      for (const c of bar.cells) {
        const a = acc.get(c.level);
        if (a) {
          a.b += c.buy;
          a.s += c.sell;
        } else acc.set(c.level, { b: c.buy, s: c.sell });
      }
    }
    const levels: ProfileLevel[] = [...acc.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([level, v]) => ({ level, price: this.priceOfLevel(level), buy: v.b, sell: v.s }));
    if (!levels.length) return { levels, pocLevel: null, vahLevel: null, valLevel: null, maxVolume: 0, total: 0 };
    let poc = levels[0];
    let total = 0;
    for (const l of levels) {
      total += l.buy + l.sell;
      if (l.buy + l.sell > poc.buy + poc.sell) poc = l;
    }
    const cellsLike = levels.map((l) => ({ level: l.level, buy: l.buy, sell: l.sell }));
    const [val, vah] = valueArea(cellsLike, poc.level, this.settings.valueAreaPct);
    return { levels, pocLevel: poc.level, vahLevel: vah, valLevel: val, maxVolume: poc.buy + poc.sell, total };
  }

  /** Stacked-imbalance zones, extended until a later bar trades through them. */
  zones(): ImbalanceZone[] {
    if (this.zonesCache?.version === this.version) return this.zonesCache.value;
    const bars = this.bars();
    const out: ImbalanceZone[] = [];
    const size = bars.length;
    let base = 1;
    while (base < size) base <<= 1;
    const minTree = new Float64Array(base * 2);
    const maxTree = new Float64Array(base * 2);
    minTree.fill(Number.POSITIVE_INFINITY);
    maxTree.fill(Number.NEGATIVE_INFINITY);
    for (let i = 0; i < size; i++) {
      minTree[base + i] = bars[i].loLevel;
      maxTree[base + i] = bars[i].hiLevel;
    }
    for (let i = base - 1; i > 0; i--) {
      minTree[i] = Math.min(minTree[i * 2], minTree[i * 2 + 1]);
      maxTree[i] = Math.max(maxTree[i * 2], maxTree[i * 2 + 1]);
    }
    const firstBelow = (start: number, threshold: number): number => {
      const find = (node: number, left: number, right: number): number => {
        if (right <= start || minTree[node] >= threshold) return -1;
        if (right - left === 1) return left < size ? left : -1;
        const mid = (left + right) >>> 1;
        const inLeft = find(node * 2, left, mid);
        return inLeft >= 0 ? inLeft : find(node * 2 + 1, mid, right);
      };
      return size && start < size ? find(1, 0, base) : -1;
    };
    const firstAbove = (start: number, threshold: number): number => {
      const find = (node: number, left: number, right: number): number => {
        if (right <= start || maxTree[node] <= threshold) return -1;
        if (right - left === 1) return left < size ? left : -1;
        const mid = (left + right) >>> 1;
        const inLeft = find(node * 2, left, mid);
        return inLeft >= 0 ? inLeft : find(node * 2 + 1, mid, right);
      };
      return size && start < size ? find(1, 0, base) : -1;
    };
    bars.forEach((bar, i) => {
      for (const run of bar.stacked) {
        const through = run.side === 1 ? firstBelow(i + 1, run.loLevel) : firstAbove(i + 1, run.hiLevel);
        out.push({
          ...run,
          t: bar.t,
          loPrice: this.priceOfLevel(run.loLevel),
          hiPrice: this.priceOfLevel(run.hiLevel + 1),
          endT: through >= 0 ? bars[through].t : null,
        });
      }
    });
    this.zonesCache = { version: this.version, value: out };
    return out;
  }

  /** Bar POCs no later bar has traded at. */
  nakedPocs(): { t: number; level: number; price: number }[] {
    if (this.nakedPocsCache?.version === this.version) return this.nakedPocsCache.value;
    const bars = this.bars();
    const candidates = bars.filter((bar) => !bar.summaryOnly && Number.isFinite(bar.pocLevel)).map((bar) => bar.pocLevel);
    const levels = [...new Set(candidates)].sort((a, b) => a - b);
    const bit = new Float64Array(levels.length + 2);
    const addPoint = (index: number, value: number) => {
      for (let i = index; i < bit.length; i += i & -i) bit[i] += value;
    };
    const pointValue = (index: number): number => {
      let value = 0;
      for (let i = index; i > 0; i -= i & -i) value += bit[i];
      return value;
    };
    const rangeAdd = (left: number, right: number) => {
      addPoint(left + 1, 1);
      addPoint(right + 2, -1);
    };
    const out: { t: number; level: number; price: number }[] = [];
    for (let i = bars.length - 1; i >= 0; i--) {
      const bar = bars[i];
      if (i < bars.length - 1 && !bar.summaryOnly && Number.isFinite(bar.pocLevel)) {
        const at = lowerBoundNumber(levels, bar.pocLevel);
        if (pointValue(at + 1) === 0) out.push({ t: bar.t, level: bar.pocLevel, price: this.priceOfLevel(bar.pocLevel) });
      }
      if (!Number.isFinite(bar.loLevel) || !Number.isFinite(bar.hiLevel)) continue;
      const left = lowerBoundNumber(levels, bar.loLevel);
      const right = upperBoundNumber(levels, bar.hiLevel) - 1;
      if (left <= right) rangeAdd(left, right);
    }
    out.reverse();
    this.nakedPocsCache = { version: this.version, value: out };
    return out;
  }
}

function lowerBoundNumber(values: readonly number[], target: number): number {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (values[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBoundNumber(values: readonly number[], target: number): number {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (values[mid] <= target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function stackedRuns(cells: FpCell[], min: number): StackedRun[] {
  const out: StackedRun[] = [];
  const scan = (side: 1 | -1) => {
    let runHi: number | null = null;
    let prev: number | null = null;
    let count = 0;
    const close = () => {
      if (count >= min && runHi !== null && prev !== null) out.push({ side, hiLevel: runHi, loLevel: prev });
      runHi = null;
      count = 0;
    };
    for (const c of cells) {
      const hit = side === 1 ? c.buyImb : c.sellImb;
      if (hit && prev !== null && runHi !== null && c.level === prev - 1) {
        count++;
        prev = c.level;
      } else if (hit) {
        close();
        runHi = c.level;
        prev = c.level;
        count = 1;
      } else {
        close();
        prev = c.level;
      }
    }
    close();
  };
  scan(1);
  scan(-1);
  return out;
}

/** Expand from the POC one level at a time toward the larger neighbour until pct of volume is covered. */
export function valueArea(
  cells: { level: number; buy: number; sell: number }[],
  pocLevel: number,
  pct: number,
): [number, number] {
  const vol = new Map<number, number>();
  let total = 0;
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const c of cells) {
    const v = c.buy + c.sell;
    vol.set(c.level, v);
    total += v;
    lo = Math.min(lo, c.level);
    hi = Math.max(hi, c.level);
  }
  let a = pocLevel;
  let b = pocLevel;
  let covered = vol.get(pocLevel) ?? 0;
  while (covered < total * pct && (a > lo || b < hi)) {
    const up = b < hi ? vol.get(b + 1) ?? 0 : -1;
    const down = a > lo ? vol.get(a - 1) ?? 0 : -1;
    if (up >= down) {
      b++;
      covered += Math.max(0, up);
    } else {
      a--;
      covered += Math.max(0, down);
    }
  }
  return [a, b];
}

/**
 * Heuristic absorption: a heavy level in the outer third of the bar where
 * the aggressors lost — heavy buying near the high but the bar closes at
 * at least one row lower (sellers absorbed), or the mirror image at the low.
 */
function markAbsorption(
  cells: FpCell[],
  close: number | null,
  levelOf: (p: number) => number,
  hi: number,
  lo: number,
  mult: number,
  avgLevelVol: number,
): void {
  if (close === null || hi - lo < 2) return;
  const closeLevel = levelOf(close);
  const third = (hi - lo) / 3;
  for (const c of cells) {
    const v = c.buy + c.sell;
    if (v < mult * avgLevelVol) continue;
    if (c.level >= hi - third && c.buy > c.sell * 1.25 && closeLevel <= c.level - 1) c.absorption = -1;
    else if (c.level <= lo + third && c.sell > c.buy * 1.25 && closeLevel >= c.level + 1) c.absorption = 1;
  }
}

/** Human row sizes for a tick: 1-2-5 ladder in multiples of the tick. */
export function rowSizeLadder(tick: number): number[] {
  const out: number[] = [];
  for (const mag of [1, 10, 100, 1000, 10000]) for (const k of [1, 2, 5]) out.push(Number((tick * k * mag).toPrecision(10)));
  return out;
}

/** Finest row fetched from Feed: the first ladder step ≥ `targetBps` of price. */
export function autoBaseStep(price: number, tick: number, targetBps = 0.5): number {
  const want = (price * targetBps) / 10_000;
  const ladder = rowSizeLadder(tick);
  return ladder.find((s) => s >= want) ?? ladder[ladder.length - 1];
}

export function tickFromVenues(venues: VenueInfo[], price: number): number {
  const known = venues.map((v) => v.tickSize).filter((t): t is number => t != null && t > 0);
  if (known.length) return Math.max(...known);
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(price, 1e-9))) - 4);
  return Number(mag.toPrecision(1));
}
