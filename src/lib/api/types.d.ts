// Type-only shapes used by offline visualizations. No service code is included.
export type RenderType = "line" | "area" | "overlay" | "band" | "heatmap";
export type Tier = "free" | "indicators" | "full_api";
export interface SymbolPickerEntry {
    venues?: string[];
    symbol: string;
    model_timeframes: string[];
    default_model_timeframe: string;
}
export interface ModelAvailability {
    live_readings?: boolean;
    symbol: string;
    model_timeframes: string[];
    families: Record<string, string[]>;
    readings: Record<string, string[]>;
}
export interface CandleCoverage {
    reportedSymbol?: string | null;
    source: "gold" | "venue";
    baseTimeframe: string | null;
    actualBaseBars: number | null;
    expectedBaseBars: number | null;
    method: string | null;
    state: "full-count" | "forming" | "partial" | "invalid" | "unreported";
}
export interface Bar {
    coverage?: CandleCoverage;
    symbol: string;
    timeframe: string;
    ts_open: string;
    open: number | null;
    high: number | null;
    low: number | null;
    close: number | null;
    volume: number | null;
    turnover: number | null;
}
export interface ReadingSpec {
    id: string;
    family: string;
    label: string;
    description: string | null;
    field_path: string[];
    default_render: RenderType;
    unit: string | null;
    scale: string | null;
    requires_tier: Tier;
    locked: boolean;
}
export interface SeriesPoint {
    ts_open: string;
    value: number | null;
    payload: unknown | null;
}
export interface ReadingSeries {
    reading_id: string;
    model_timeframe?: string | null;
    points: SeriesPoint[];
}
export interface MetricPoint {
    ts_open: string;
    value: number | null;
}
export interface MetricSpec {
    id: string;
    family: string;
    label: string;
    description: string | null;
    column: string;
    feature_key: string | null;
    field_path: string[];
    default_render: "line" | "histogram" | "area";
    scale: string | null;
    unit: string | null;
}
export interface MetricSeriesItem {
    metric_id: string;
    pipeline_timeframe: string;
    points: MetricPoint[];
}
export interface FsaeZone {
    zone_low: number;
    zone_high: number;
    anomaly_score?: number;
    confidence?: number;
}
export type ExchangeName = "binance" | "bybit" | "okx";
export type MarketDataSource = ExchangeName | "hyperliquid" | "coinbase" | "kraken" | "gate" | "bitget";
