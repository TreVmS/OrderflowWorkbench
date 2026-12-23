/**
 * On-chain (plan v2, stages 5А and 5В) from free public sources, served by Feed
 * `/onchain/overview` and `/onchain/series`. Wave 1: BTC, ETH, SOL. Wave 2: Arbitrum, Base, BNB Chain,
 * Tron (reserves split by chain, ARB, BNB, TRX, exchange-related stablecoin transfers).
 * Types, the chart metric and small formatting helpers.
 */

import type { MetricPoint } from "@/lib/api/types";

export type OnchainSourceStatus = "ok" | "stale" | "error" | "starting";

export interface OnchainSource {
  id: "defillama_stablecoins" | "defillama_cex" | "mempool" | "eth_rpc" | "arbitrum_rpc" | "base_rpc" | "bsc_rpc" | "trongrid";
  name: string;
  url: string;
  cadence: string;
  status: OnchainSourceStatus;
  last_ok: number | null;
  last_error: string | null;
  last_error_at: number | null;
  note: string | null;
}

export type OnchainChain = "bitcoin" | "ethereum" | "solana" | "arbitrum" | "base" | "bsc" | "tron";

/** Display names; "bsc" is BNB Chain. */
export const CHAIN_NAMES: Record<string, string> = {
  bitcoin: "Bitcoin",
  ethereum: "Ethereum",
  solana: "Solana",
  arbitrum: "Arbitrum",
  base: "Base",
  bsc: "BNB Chain",
  tron: "Tron",
};

export const chainName = (c: string) => CHAIN_NAMES[c] ?? c;

/** Short chain label for tight cells ("BSC", never "BNB", which reads as the coin). */
export const chainShort = (c: string) => (c === "bsc" ? "BSC" : chainName(c));

/** Chain display order. */
export const CHAIN_ORDER = ["bitcoin", "ethereum", "solana", "tron", "bsc", "arbitrum", "base"];

/** Block explorers for transaction links. */
export const TX_EXPLORER: Record<string, string> = {
  bitcoin: "https://explorer.example.invalid/transaction/",
  ethereum: "https://explorer.example.invalid/transaction/",
  arbitrum: "https://explorer.example.invalid/transaction/",
  base: "https://explorer.example.invalid/transaction/",
  bsc: "https://explorer.example.invalid/transaction/",
  tron: "https://explorer.example.invalid/transaction/",
};

export interface OnchainStable {
  coin: "all" | "USDT" | "USDC";
  chain: "all" | Exclude<OnchainChain, "bitcoin">;
  usd: number;
  as_of: string;
  change_1d: number | null;
  change_7d: number | null;
  change_30d: number | null;
  change_90d: number | null;
  stale: boolean;
}

export interface OnchainReserveChain {
  chain: OnchainChain;
  balance: number | null;
  flow_7d: number | null;
  flow_30d: number | null;
  exchanges: number;
  history_from: string | null;
}

export interface OnchainReserve {
  asset: "BTC" | "ETH" | "SOL" | "USDT" | "USDC" | "ARB" | "BNB" | "TRX";
  balance: number | null;
  as_of: number | null;
  flow_last_day: number | null;
  flow_last_day_date: string | null;
  flow_7d: number | null;
  flow_30d: number | null;
  /** 7-day net flow against the 90 days before it, in standard deviations of a 7-day sum. */
  flow_7d_z: number | null;
  excluded_days: number;
  history_from: string | null;
  /** Per chain, largest balance first (from method_version 2; absent before). */
  chains?: OnchainReserveChain[];
  exchanges: { exchange: string; balance: number; flow_7d: number | null; as_of: number }[];
}

export interface OnchainTransferAgg {
  chain: Exclude<OnchainChain, "solana">;
  asset: "BTC" | "ETH" | "USDT" | "USDC";
  n: number;
  total: number;
  to_cex: number;
  from_cex: number;
  net_to_cex: number;
  threshold: number;
}

export interface OnchainTransfer {
  chain: string;
  asset: string;
  tx: string;
  ts: number;
  amount: number;
  from: string | null;
  to: string | null;
  direction: "to_exchange" | "from_exchange" | "exchange_to_exchange" | "internal" | "unlabelled";
}

export interface OnchainOverview {
  method_version: number;
  generated_at: number;
  stablecoins: OnchainStable[];
  reserves: OnchainReserve[];
  reserve_rules: { flow: string; jump_share: number; exchanges: string[] };
  transfers: {
    window_hours: number;
    assets: OnchainTransferAgg[];
    recent: OnchainTransfer[];
    coverage: { chain: string; blocks: number; hours: number; share: number | null }[];
    thresholds: Record<string, number>;
    /** Stablecoin threshold on the wave 2 chains, where only exchange-related transfers are read. */
    thresholds_wave2?: Record<string, number>;
    wave2?: { chains: string[]; scope: "exchange_only"; note: string };
    address_book: { addresses: Record<string, number>; exchanges: string[] };
  };
  sources: OnchainSource[];
}

export const ONCHAIN_SERIES_METRICS = [
  "cex_netflow",
  "cex_reserve",
  "transfers_net",
  "transfers_total",
  "transfers_to_cex",
  "transfers_from_cex",
  "stable_supply",
] as const;
export type OnchainSeriesMetric = (typeof ONCHAIN_SERIES_METRICS)[number];

export interface OnchainSeries {
  metric: OnchainSeriesMetric;
  asset: string;
  chain: string;
  interval: "1d" | "1h";
  source: OnchainSource["id"];
  points: [number, number][];
}

/** Chart metric id: one card, the `view` param picks what it shows. */
export const ONCHAIN_METRIC = "custom.onchain";
/** `view` param index -> series metric. Order matches the param options in customMetrics/schema.ts. */
export const ONCHAIN_VIEWS: OnchainSeriesMetric[] = ["cex_netflow", "cex_reserve", "transfers_net", "stable_supply"];

export const ONCHAIN_ASSETS = ["BTC", "ETH", "SOL", "ARB", "BNB", "TRX"] as const;
export type OnchainAsset = (typeof ONCHAIN_ASSETS)[number];

/** Chart symbol to its on-chain asset ("BTCUSDT" -> "BTC"); null for coins without on-chain data. */
export function onchainAsset(symbol: string | null | undefined): OnchainAsset | null {
  const base = String(symbol ?? "")
    .toUpperCase()
    .replace(/[-_/].*$/, "")
    .replace(/(USDT|USDC|USD|PERP)$/, "");
  return (ONCHAIN_ASSETS as readonly string[]).includes(base) ? (base as OnchainAsset) : null;
}

/** Request for one chart instance: which series, and whether the coin has it at all. */
export function onchainRequest(
  symbol: string | null | undefined,
  view: number | undefined,
): { metric: OnchainSeriesMetric; asset: string } | null {
  const metric = ONCHAIN_VIEWS[Math.max(0, Math.min(ONCHAIN_VIEWS.length - 1, Math.round(view ?? 0)))];
  if (metric === "stable_supply") return { metric, asset: "ALL" };
  const asset = onchainAsset(symbol);
  if (!asset) return null;
  // Large transfers are scanned for BTC and ETH only (wave 2 reads stablecoins, not native coins).
  if (metric === "transfers_net" && asset !== "BTC" && asset !== "ETH") return null;
  return { metric, asset };
}

/**
 * Places a daily or hourly series on the chart's bars. Each bar takes the value of the period that
 * contains its open; a bar coarser than the period sums the flow periods inside it (levels take the
 * last one). Bars before the series or after its last period stay empty, never zero.
 */
export function alignToBars(
  points: [number, number][],
  barTimes: number[],
  periodMs: number,
  mode: "flow" | "level",
): (number | null)[] {
  if (!points.length || !barTimes.length) return barTimes.map(() => null);
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const first = sorted[0][0];
  const end = sorted[sorted.length - 1][0] + periodMs;
  const step = barTimes.length > 1 ? Math.max(1, barTimes[1] - barTimes[0]) : periodMs;
  const out: (number | null)[] = [];
  let j = 0;
  for (let i = 0; i < barTimes.length; i++) {
    const start = barTimes[i];
    const barEnd = i + 1 < barTimes.length ? barTimes[i + 1] : start + step;
    if (!Number.isFinite(start) || start >= end) {
      out.push(null);
      continue;
    }
    if (step > periodMs) {
      // Coarse bar: aggregate the periods that start inside it.
      while (j < sorted.length && sorted[j][0] < start) j++;
      let sum = 0;
      let lastV: number | null = null;
      for (let k = j; k < sorted.length && sorted[k][0] < barEnd; k++) {
        sum += sorted[k][1];
        lastV = sorted[k][1];
      }
      out.push(lastV == null ? null : mode === "flow" ? sum : lastV);
    } else {
      if (start < first) {
        out.push(null);
        continue;
      }
      while (j + 1 < sorted.length && sorted[j + 1][0] <= start) j++;
      const [t, v] = sorted[j];
      out.push(start < t + periodMs || mode === "level" ? v : null);
    }
  }
  return out;
}

export function onchainPoints(
  series: OnchainSeries | null | undefined,
  bars: { ts_open?: string; ts?: string | number }[],
): MetricPoint[] {
  const times = bars.map((b) => {
    const raw = b.ts_open ?? b.ts;
    return typeof raw === "number" ? raw : Date.parse(String(raw ?? ""));
  });
  const level = series?.metric === "cex_reserve" || series?.metric === "stable_supply";
  const values = series
    ? alignToBars(series.points, times, series.interval === "1h" ? 3_600_000 : 86_400_000, level ? "level" : "flow")
    : times.map(() => null);
  return bars.map((b, i) => ({ ts_open: String(b.ts_open ?? b.ts ?? ""), value: values[i] }));
}

/** Compact coin amount: 1,235 BTC, 12.3K ETH, 4.56M SOL, $1.23B. */
export function fmtCoin(v: number | null | undefined, asset: string, signed = false): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const stable = asset === "USDT" || asset === "USDC" || asset === "USD";
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : signed && v > 0 ? "+" : "";
  const [n, suf] = a >= 1e9 ? [a / 1e9, "B"] : a >= 1e6 ? [a / 1e6, "M"] : a >= 1e4 ? [a / 1e3, "K"] : [a, ""];
  const digits = suf ? (n >= 100 ? 0 : n >= 10 ? 1 : 2) : a >= 100 ? 0 : a >= 1 ? 2 : 3;
  const body = n.toLocaleString("en-US", { maximumFractionDigits: digits });
  return stable ? `${sign}$${body}${suf}` : `${sign}${body}${suf} ${asset}`;
}
