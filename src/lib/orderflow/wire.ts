/**
 * Wire format for supplied order-flow observations and the browser. Arrays instead of objects keep live frames small.
 */

import type { PrintInfo } from "./marketPrint";

export type VenueInfo = {
  exchange: string;
  native: string;
  /** Feed sizes → base coin. Feed already scales contract venues, so this stays 1. */
  sizeMultiplier: number;
  tickSize: number | null;
};

/** [minuteMs, venueIndex, open, high, low, close, buyQty, sellQty, trades] from Feed minute footprints. */
export type WireBar = [number, number, number, number, number, number, number, number, number];

/** [tsMs, price, baseQty, side (1 = buy order / shorts liquidated, -1 = sell / longs), venueIndex] */
export type WireLiquidation = [number, number, number, 1 | -1, number, ("bankruptcy" | "order" | "unknown")?];

/** [exchangeTsMs, price, baseQty, side (1 = buy aggressor, -1 = sell aggressor), venueIndex] */
export type WireTrade = [number, number, number, 1 | -1, number];

/** [price, baseQty] sorted best-first. */
export type WireLevel = [number, number];

/** Limits refer to Terminal's sampled L2; the upstream exchange may expose more.
 * No order IDs, queue position or individual add/cancel events exist in L2. */
export type BookDepth = {
  scope: "received" | "near-sample" | "waiting";
  reason?: "resync" | "capacity" | "invalid" | "disconnect";
  clock: "exchange" | "receipt";
  receivedAt: number;
  revision: number;
  /** Crossed (not credible) levels removed since the last authoritative snapshot. */
  corrected: number;
  retainedBids: number;
  retainedAsks: number;
};
export type WireBook = {
  /** Optional for compatibility with older origins. New producers tag every frame with the ready stream's epoch. */
  epoch?: number;
  venue: number;
  ts: number;
  bids: WireLevel[];
  asks: WireLevel[];
  depth?: BookDepth;
  /** Client-side validation only. A rejected/partial frame never has usable live levels. */
  observedIssue?: "invalid" | "sample";
};

/** [bucketMs, price, buyQty, sellQty, trades, venueIndex] — price on the base grid (half-even). */
export type WireFootprintRow = [number, number, number, number, number, number];

/** [minuteMs, venueIndex, open, high, low, close, firstTs, lastTs] from trades the hub observed. */
export type WireOhlc = [number, number, number, number, number, number, number, number];

export type LiveReady = {
  symbol: string;
  code: string;
  venues: VenueInfo[];
  serverTime: number;
  epoch: number;
  lastPrice: number | null;
  /** Initial replay rows emitted immediately after ready, before new trade batches. */
  replayCount?: number;
};

export type PrintCoverage = {
  from: number; classified: number; unknown: number; classifiedQty: number; unknownQty: number;
};
export type VenueSnap = {
  exchange: string;
  bid: number | null;
  ask: number | null;
  mid: number | null;
  spread: number | null;
  lagP50: number | null;
  vol: number;
  buy: number;
  /** Hub observation since this epoch, not a statement about exchange-wide trade coverage. */
  printCoverage?: PrintCoverage;
};

export type LiveStatus = {
  upstream: "connecting" | "open" | "closed" | "unavailable";
  epoch: number;
  lastTradeAt: number | null;
  lastBookAt: number | null;
  tradeFresh: boolean;
  bookFresh: boolean;
  dataFresh: boolean;
  lagP50: number | null;
  lagP95: number | null;
  tradesPerSec: number;
  bookMsgsPerSec: number;
  uncrossedLevels: number;
  sequenceGaps: number;
  /** Venue books Feed flagged out of sequence that the hub reseeded. */
  bookResets: number;
  watchingSince: number;
  venues: VenueSnap[];
};

export type FlowAlertKind = "stacked" | "absorption" | "whale";

export type FlowAlert = {
  marketPrint?: PrintInfo;
  id: string;
  ts: number;
  symbol: string;
  kind: FlowAlertKind;
  side: 1 | -1;
  price: number;
  qty: number;
};

export type FootprintHistory = {
  symbol: string;
  code: string;
  step: number;
  from: number;
  to: number;
  venues: VenueInfo[];
  rows: WireFootprintRow[];
  ohlc: WireOhlc[];
  /** Minute bars before `cellsFrom` (no price levels, OHLC and buy/sell only). */
  bars: WireBar[];
  liquidations: WireLiquidation[];
  /** Trade-level cells exist from this minute on. */
  cellsFrom: number;
  retentionMinutes: number;
  /** Whether every historical price-bin chunk requested by this read succeeded. */
  levelsReadComplete?: boolean;
  /** Failed and total price-bin chunks; omitted when levels were not requested. */
  levelReadFailures?: number;
  levelReadChunks?: number;
  levelsFrom?:number;
  levelFailedRanges?:[number,number][];
  /** Read failures are separate from genuine absence of trades in a minute. */
  barsReadComplete?: boolean;
  barReadFailures?: number;
  barReadChunks?: number;
  barFailedRanges?: [number,number][];
};

export type HeatmapHistory = {
  historyStatus?:"available"|"empty"|"unavailable";
  historyColumns?:number;
  requestedMinutes?:number;
  historyFrom?:number|null;
  historyTo?:number|null;
  historySource?:string|null;
  historyErrors?:string[];
  symbol: string;
  venues: VenueInfo[];
  intervalMs: number;
  /** One column per sample: [ts, venue, bids..., asks...] flattened as WireBook. */
  columns: WireBook[];
};
