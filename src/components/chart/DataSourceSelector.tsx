"use client";

import type { MarketDataSource } from "@/lib/api/types";

interface Props {
  value: MarketDataSource;
  onChange: (source: MarketDataSource) => void;
  available?: MarketDataSource[];
}

const SOURCES: { id: MarketDataSource; label: string }[] = [
  { id: "binance", label: "Binance" },
  { id: "bybit", label: "Bybit" },
  { id: "okx", label: "OKX" },
  { id: "hyperliquid", label: "Hyperliquid" },
  { id: "coinbase", label: "Coinbase" },
  { id: "kraken", label: "Kraken" },
  { id: "gate", label: "Gate" },
  { id: "bitget", label: "Bitget" },
];

/** Venue selector for public market-data candles. */
export default function DataSourceSelector({ value, onChange, available }: Props) {
  const sources = available?.length ? SOURCES.filter((s) => available.includes(s.id)) : SOURCES;
  return (
    <div className="grid grid-cols-2 gap-1 rounded border border-graphite-light bg-blackout p-1" role="tablist" aria-label="Market data venue">
      {sources.map((s) => {
        const active = s.id === value;
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`min-w-0 rounded px-2 py-2 font-ui text-xs transition-colors ${
              active
                ? "bg-whiteout font-medium text-graphite-deep"
                : "text-neon-ash hover:text-whiteout"
            }`}
            onClick={() => onChange(s.id)}
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
}
