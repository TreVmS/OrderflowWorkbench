const VENUE_LABELS: Record<string, string> = {
  bybit: "Bybit",
  binance: "Binance",
  okx: "OKX",
  hyperliquid: "Hyperliquid",
  coinbase: "Coinbase",
  kraken: "Kraken",
  gate: "Gate",
  bitget: "Bitget",
  deribit: "Deribit",
};

const VENUE_SHORT: Record<string, string> = {
  bybit: "BY",
  binance: "BN",
  okx: "OK",
  hyperliquid: "HL",
  coinbase: "CB",
  kraken: "KR",
  gate: "GT",
  bitget: "BG",
  deribit: "DR",
};

export function venueLabel(code: string): string {
  return VENUE_LABELS[code.toLowerCase()] ?? code.toUpperCase();
}

export function venueShort(code: string): string {
  return VENUE_SHORT[code.toLowerCase()] ?? code.slice(0, 2).toUpperCase();
}
