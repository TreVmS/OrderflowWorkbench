/** Shapes of Feed GET /hyperliquid/* (plan v2, stage 5Б). All figures cover tracked public addresses only. */

export type HlSource = {
  venue: "hyperliquid";
  coverage: "tracked_addresses";
  accounts_tracked: number;
  accounts_polled: number;
  selection: string;
  round_seconds: number;
  leaderboard_at: string | null;
  note: string;
  api: string;
};

export type HlCoin = {
  coin: string;
  mark_px: number | null;
  oi_contracts: number | null;
  oi_notional: number | null;
  funding_1h: number | null;
  long_notional: number;
  short_notional: number;
  long_accounts: number;
  short_accounts: number;
  tracked_share_of_oi: number | null;
  net_change_round: number;
  at_risk_long_3: number;
  at_risk_short_3: number;
  at_risk_long_10: number;
  at_risk_short_10: number;
  liq_long_round: number;
  liq_short_round: number;
  net_change_1h?: number;
  net_change_24h?: number;
  liq_long_24h?: number;
  liq_short_24h?: number;
};

export type HlOverview = {
  as_of: string | null;
  source: HlSource;
  totals: {
    long_notional: number;
    short_notional: number;
    at_risk_long_3: number;
    at_risk_short_3: number;
    net_1h: number;
    net_24h: number;
    liq_long_24h: number;
    liq_short_24h: number;
    coins: number;
  };
  coins: HlCoin[];
};

export type HlLevel = { px: number; long_notional: number; short_notional: number; positions: number };

export type HlTopPosition = {
  address: string;
  label: string | null;
  side: "long" | "short";
  size: number;
  notional: number;
  entry_px: number | null;
  liquidation_px: number | null;
  liquidation_distance: number | null;
  leverage: number | null;
  leverage_type: string | null;
  unrealized_pnl: number | null;
};

/** history row: [ts, mark_px, long, short, long_accounts, short_accounts, net_change, arl3, ars3, arl10, ars10, liq_long, liq_short, oi_notional, funding] */
export type HlHistoryRow = (number | null)[];

export type HlPositioning = {
  coin: string;
  as_of: string | null;
  source: HlSource;
  range: string;
  latest: HlCoin | null;
  history_columns: string[];
  history: HlHistoryRow[];
  levels: HlLevel[];
  levels_note: string;
  top_positions: HlTopPosition[];
};

export type HlLiquidation = {
  ts: number;
  address: string;
  coin: string;
  position_side: "long" | "short";
  size: number;
  px: number;
  mark_px: number | null;
  notional: number;
  method: string | null;
  hash: string | null;
};

export type HlChange = {
  ts: number;
  address: string;
  label: string | null;
  coin: string;
  prev_size: number;
  size: number;
  mark_px: number | null;
  notional_change: number;
  kind: "open" | "add" | "reduce" | "close" | "flip";
};

export type HlList<T> = { coin: string | null; source: HlSource; items: T[] };

export const HL_RANGES = ["24h", "7d", "30d", "90d"] as const;
export type HlRange = (typeof HL_RANGES)[number];

export const shortAddress = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
export const usdCompact = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v)
    ? "—"
    : v === 0
      ? "$0"
      : new Intl.NumberFormat("en", { notation: "compact", style: "currency", currency: "USD", maximumFractionDigits: v >= 1e9 ? 2 : 1 }).format(v);
export const signedUsd = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${usdCompact(Math.abs(v))}`);
export const px = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("en", { maximumFractionDigits: v < 1 ? 6 : v < 100 ? 4 : 2 }));
