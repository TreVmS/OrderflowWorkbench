export type OrganismRegime = "TREND_UP" | "TREND_DOWN" | "RANGE" | "HIGH_VOL";

export type OrganismState = {
  symbol: string;
  last: number;
  changePct: number;
  priceVelocity: number;
  volume: number;
  buyPressure: number;
  sellPressure: number;
  absorption: number;
  liquidityImbalance: number;
  hurst: number;
  dfa: number;
  volatility: number;
  regime: OrganismRegime;
  regimeProbability: number;
  entropy: number;
  confidence: number;
  pulse: number;
  pulseSide: number;
  midShift: number;
};

export type TickerSnapshot = {
  symbol?: string;
  lastPrice: number;
  price24hPcnt: number;
  high24: number;
  low24: number;
  turnover24: number;
  bid1Size: number;
  ask1Size: number;
  prevPrice1h?: number | null;
};

export type TradeTick = {
  id: string;
  price: number;
  size: number;
  side: "Buy" | "Sell";
  time: number;
};

export type BookLevel = { price: number; size: number };

export type OrganismLive = {
  state: OrganismState;
  trades: TradeTick[];
  bids: BookLevel[];
  asks: BookLevel[];
};

function clamp(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, n));
}

function tanh(n: number): number {
  const e = Math.exp(2 * clamp(n, -20, 20));
  return (e - 1) / (e + 1);
}

export const FALLBACK_ORGANISM: OrganismState = {
  symbol: "BTCUSDT",
  last: 0,
  changePct: 0,
  priceVelocity: 0,
  volume: 0.45,
  buyPressure: 0.5,
  sellPressure: 0.5,
  absorption: 0.4,
  liquidityImbalance: 0,
  hurst: 0.5,
  dfa: 0.5,
  volatility: 0.28,
  regime: "RANGE",
  regimeProbability: 0.55,
  entropy: 0.45,
  confidence: 0.5,
  pulse: 0.2,
  pulseSide: 0,
  midShift: 0,
};

export const FALLBACK_LIVE: OrganismLive = {
  state: FALLBACK_ORGANISM,
  trades: [],
  bids: [],
  asks: [],
};

/** Map a venue ticker into the compact vector that drives the hero field. */
export function organismStateFromTicker(raw: TickerSnapshot): OrganismState | null {
  const last = raw.lastPrice;
  if (!(last > 0)) return null;
  const changePct = raw.price24hPcnt * 100;
  if (!Number.isFinite(changePct)) return null;

  const high = raw.high24 > 0 ? raw.high24 : last;
  const low = raw.low24 > 0 ? raw.low24 : last;
  const range = Math.max(0, high - low) / last;
  const volatility = clamp(range / 0.09, 0, 1);

  const bid = Math.max(0, raw.bid1Size);
  const ask = Math.max(0, raw.ask1Size);
  const depth = bid + ask;
  const buyPressure = depth > 0 ? bid / depth : 0.5;
  const liquidityImbalance = buyPressure * 2 - 1;

  const turnover = Math.max(0, raw.turnover24);
  const volume = clamp(Math.log10(turnover / 8e7) / 2.4, 0, 1);
  const displacement = clamp(Math.abs(changePct) / 8, 0, 1);
  const absorption = clamp(volume * (1 - displacement * 0.85) + (1 - volatility) * 0.08, 0, 1);

  const hourPct =
    raw.prevPrice1h && raw.prevPrice1h > 0 ? ((last - raw.prevPrice1h) / raw.prevPrice1h) * 100 : changePct / 8;
  const sameSign = Math.sign(hourPct) === 0 || Math.sign(changePct) === 0 || Math.sign(hourPct) === Math.sign(changePct);
  const hurst = clamp((sameSign ? 0.62 : 0.41) + Math.abs(changePct) / 50 - volatility * 0.08, 0.32, 0.78);
  const dfa = clamp(hurst * 0.85 + volatility * 0.18, 0.3, 0.85);

  let regime: OrganismRegime = "RANGE";
  let fit = 0.55;
  if (volatility > 0.72 && Math.abs(changePct) < 1.6) {
    regime = "HIGH_VOL";
    fit = clamp(0.55 + volatility * 0.4, 0.55, 0.92);
  } else if (changePct > 1.7) {
    regime = "TREND_UP";
    fit = clamp(0.55 + changePct / 12, 0.55, 0.94);
  } else if (changePct < -1.7) {
    regime = "TREND_DOWN";
    fit = clamp(0.55 + Math.abs(changePct) / 12, 0.55, 0.94);
  } else {
    fit = clamp(0.52 + (1 - displacement) * 0.28, 0.52, 0.86);
  }

  const entropy = clamp(
    (regime === "HIGH_VOL" ? 0.72 : regime === "RANGE" ? 0.48 : 0.28) + volatility * 0.15 - absorption * 0.08,
    0.12,
    0.9,
  );
  const confidence = clamp(fit * (1 - entropy * 0.35), 0.28, 0.92);

  return {
    symbol: (raw.symbol || "BTCUSDT").toUpperCase(),
    last,
    changePct,
    priceVelocity: tanh(changePct / 3.2),
    volume,
    buyPressure,
    sellPressure: 1 - buyPressure,
    absorption,
    liquidityImbalance,
    hurst,
    dfa,
    volatility,
    regime,
    regimeProbability: fit,
    entropy,
    confidence,
    pulse: 0.2,
    pulseSide: liquidityImbalance,
    midShift: 0,
  };
}

export function parseBybitTicker(item: Record<string, unknown>): TickerSnapshot | null {
  const last = Number.parseFloat(String(item.lastPrice ?? ""));
  const pct = Number.parseFloat(String(item.price24hPcnt ?? ""));
  if (!(last > 0) || !Number.isFinite(pct)) return null;
  return {
    symbol: String(item.symbol ?? "BTCUSDT"),
    lastPrice: last,
    price24hPcnt: pct,
    high24: Number.parseFloat(String(item.highPrice24h ?? "")) || last,
    low24: Number.parseFloat(String(item.lowPrice24h ?? "")) || last,
    turnover24: Number.parseFloat(String(item.turnover24h ?? "")) || 0,
    bid1Size: Number.parseFloat(String(item.bid1Size ?? "")) || 0,
    ask1Size: Number.parseFloat(String(item.ask1Size ?? "")) || 0,
    prevPrice1h: Number.parseFloat(String(item.prevPrice1h ?? "")) || null,
  };
}

export function parseBybitTrades(list: Array<Record<string, unknown>>): TradeTick[] {
  const out: TradeTick[] = [];
  for (const row of list) {
    const price = Number.parseFloat(String(row.price ?? ""));
    const size = Number.parseFloat(String(row.size ?? ""));
    const side = String(row.side ?? "");
    if (!(price > 0) || !(size > 0) || (side !== "Buy" && side !== "Sell")) continue;
    out.push({
      id: String(row.execId ?? row.seq ?? `${row.time}-${price}-${size}`),
      price,
      size,
      side,
      time: Number.parseInt(String(row.time ?? "0"), 10) || 0,
    });
  }
  return out;
}

export function parseBybitBook(levels: unknown): BookLevel[] {
  if (!Array.isArray(levels)) return [];
  const out: BookLevel[] = [];
  for (const row of levels) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const price = Number.parseFloat(String(row[0]));
    const size = Number.parseFloat(String(row[1]));
    if (!(price > 0) || !(size > 0)) continue;
    out.push({ price, size });
  }
  return out;
}

/** Fold recent trades + L2 into the ticker backdrop so the field ticks with the tape. */
export function foldTapeIntoState(
  base: OrganismState,
  trades: TradeTick[],
  bids: BookLevel[],
  asks: BookLevel[],
): OrganismState {
  const next = { ...base };
  if (trades.length >= 2) {
    let buy = 0;
    let sell = 0;
    for (const tr of trades) {
      if (tr.side === "Buy") buy += tr.size;
      else sell += tr.size;
    }
    const tot = buy + sell;
    if (tot > 0) {
      next.buyPressure = buy / tot;
      next.sellPressure = sell / tot;
      next.pulseSide = (buy - sell) / tot;
    }
    const first = trades[trades.length - 1]!;
    const last = trades[0]!;
    const midShift = last.price > 0 && first.price > 0 ? (last.price - first.price) / first.price : 0;
    next.midShift = clamp(midShift * 800, -1, 1);
    next.priceVelocity = tanh(next.priceVelocity + next.midShift * 1.4 + next.pulseSide * 0.35);
    const notional = trades.reduce((s, tr) => s + tr.size * tr.price, 0);
    next.pulse = clamp(Math.log10(Math.max(notional, 1)) / 6.2, 0.08, 1);
    next.volume = clamp(next.volume * 0.45 + next.pulse * 0.7, 0, 1);
    const disp = Math.abs(midShift);
    next.absorption = clamp(next.pulse * (1 - clamp(disp * 2500, 0, 1)) * 0.85 + base.absorption * 0.2, 0, 1);
    next.volatility = clamp(next.volatility * 0.5 + Math.abs(next.midShift) * 0.7 + next.pulse * 0.25, 0, 1);
    if (Math.abs(next.midShift) < 0.08 && next.pulse > 0.45) next.regime = "RANGE";
    else if (next.midShift > 0.12 && next.pulseSide > 0.08) next.regime = "TREND_UP";
    else if (next.midShift < -0.12 && next.pulseSide < -0.08) next.regime = "TREND_DOWN";
    if (next.last <= 0) next.last = last.price;
  }

  const bidSum = bids.reduce((s, l) => s + l.size, 0);
  const askSum = asks.reduce((s, l) => s + l.size, 0);
  const depth = bidSum + askSum;
  if (depth > 0) {
    next.liquidityImbalance = (bidSum - askSum) / depth;
    next.buyPressure = clamp(next.buyPressure * 0.5 + bidSum / depth * 0.5, 0, 1);
    next.sellPressure = 1 - next.buyPressure;
  }
  return next;
}
