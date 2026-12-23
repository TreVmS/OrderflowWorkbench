import type { MetricSpec } from "@/lib/api/types";
import type { MetricLayoutMode } from "@/lib/layout";

export type CustomMetricParamType = "int" | "choice";

export interface CustomMetricParamOption {
  value: number;
  label: string;
  labelRu?: string;
}

export interface CustomMetricParamDef {
  key: string;
  label: string;
  labelRu?: string;
  type: CustomMetricParamType;
  min: number;
  max: number;
  step: number;
  default: number;
  /** A `choice` param stores the option index as a number, so params stay Record<string, number>. */
  options?: CustomMetricParamOption[];
  /** Shown in the series title only when it differs from the default. */
  quiet?: boolean;
}

/** Bar price fed into the indicator; the index is what params.source stores. */
export const PRICE_SOURCES: CustomMetricParamOption[] = [
  { value: 0, label: "Close", labelRu: "Закрытие" },
  { value: 1, label: "Open", labelRu: "Открытие" },
  { value: 2, label: "High", labelRu: "Максимум" },
  { value: 3, label: "Low", labelRu: "Минимум" },
  { value: 4, label: "HL2", labelRu: "HL2 (H+L)/2" },
  { value: 5, label: "HLC3", labelRu: "HLC3 (H+L+C)/3" },
  { value: 6, label: "OHLC4", labelRu: "OHLC4 (O+H+L+C)/4" },
];

const SOURCE_PARAM: CustomMetricParamDef = {
  key: "source",
  label: "Source",
  labelRu: "Источник",
  type: "choice",
  min: 0,
  max: PRICE_SOURCES.length - 1,
  step: 1,
  default: 0,
  options: PRICE_SOURCES,
  quiet: true,
};

const SMOOTH_PARAM: CustomMetricParamDef = {
  key: "smooth",
  label: "Smoothing (SMA, bars)",
  labelRu: "Сглаживание (SMA, баров)",
  type: "int",
  min: 1,
  max: 50,
  step: 1,
  default: 1,
  quiet: true,
};

/** Indicators that read one price series and can take another source than the close. */
const WITH_SOURCE = new Set([
  "custom.log_return_x",
  "custom.rsi",
  "custom.sma",
  "custom.ema",
  "custom.macd",
  "custom.zscore",
  "custom.pct_b",
  "custom.efficiency",
]);
/** Moving averages are smoothing already. */
const NO_SMOOTH = new Set(["custom.vwap", "custom.sma", "custom.ema", "custom.vol_sma", "custom.liquidations", "custom.onchain"]);

export type CustomMetricGroup = "price" | "volume" | "volatility" | "statistics" | "microstructure" | "liquidations" | "onchain";
export type CustomMetricPane = "overlay" | "stacked";

export interface CustomMetricDef {
  id: string;
  label: string;
  description: string;
  descriptionRu?: string;
  group: CustomMetricGroup;
  pane: CustomMetricPane;
  kind: "line" | "histogram";
  color: string;
  params: CustomMetricParamDef[];
}

export const CUSTOM_METRIC_PREFIX = "custom.";

const BASE_DEFS: CustomMetricDef[] = [
  {
    id: "custom.log_return_x",
    label: "Log return X",
    description: "log(priceₙ / priceₙ₋ₓ). X is configured for each chart or dashboard panel.",
    group: "price",
    pane: "stacked",
    kind: "line",
    color: "#2677fe",
    params: [{ key: "x", label: "X (bars)", labelRu: "X (баров)", type: "int", min: 1, max: 2048, step: 1, default: 20 }],
  },
  {
    id: "custom.rsi",
    label: "RSI",
    description: "Wilder RSI from close. Works on any OHLCV series, including Research datasets.",
    group: "price",
    pane: "stacked",
    kind: "line",
    color: "#a371f7",
    params: [{ key: "length", label: "Length", labelRu: "Период", type: "int", min: 2, max: 200, step: 1, default: 14 }],
  },
  {
    id: "custom.sma",
    label: "SMA",
    description: "Simple moving average of close. Overlay on price.",
    group: "price",
    pane: "overlay",
    kind: "line",
    color: "#2f81f7",
    params: [{ key: "length", label: "Length", labelRu: "Период", type: "int", min: 2, max: 500, step: 1, default: 20 }],
  },
  {
    id: "custom.ema",
    label: "EMA",
    description: "Exponential moving average of close. Overlay on price.",
    group: "price",
    pane: "overlay",
    kind: "line",
    color: "#d29922",
    params: [{ key: "length", label: "Length", labelRu: "Период", type: "int", min: 2, max: 500, step: 1, default: 21 }],
  },
  {
    id: "custom.vwap",
    label: "VWAP (session)",
    description: "Candle HLC3 weighted by volume from the start of the UTC day, Monday or month. The line and ±1σ bands require consecutive closed candles and known volume; use a fixed chart interval of 1D or less that divides a UTC day.",
    descriptionRu: "Цена свечи HLC3, взвешенная по объёму с начала дня, понедельника или месяца по UTC. Для линии и полос ±1σ нужны все закрытые свечи без пропусков и известный объём. Интервал графика должен делить сутки UTC и не превышать 1Д.",
    group: "volume",
    pane: "overlay",
    kind: "line",
    color: "#e5b66b",
    params: [
      {
        key: "reset", label: "Restarts", labelRu: "Сброс", type: "choice", min: 0, max: 2, step: 1, default: 0, quiet: true,
        options: [{ value: 0, label: "Daily", labelRu: "Каждый день" }, { value: 1, label: "Weekly", labelRu: "Каждую неделю" }, { value: 2, label: "Monthly", labelRu: "Каждый месяц" }],
      },
      {
        key: "output", label: "Line", labelRu: "Линия", type: "choice", min: 0, max: 2, step: 1, default: 0, quiet: true,
        options: [{ value: 0, label: "VWAP", labelRu: "VWAP" }, { value: 1, label: "Upper band (+1σ)", labelRu: "Верхняя (+1σ)" }, { value: 2, label: "Lower band (−1σ)", labelRu: "Нижняя (−1σ)" }],
      },
    ],
  },
  {
    id: "custom.macd",
    label: "MACD",
    description: "MACD = EMA fast − EMA slow; signal = EMA of MACD; histogram = MACD − signal.",
    group: "price",
    pane: "stacked",
    kind: "histogram",
    color: "#2677fe",
    params: [
      { key: "fast", label: "Fast", labelRu: "Быстрая EMA", type: "int", min: 2, max: 50, step: 1, default: 12 },
      { key: "slow", label: "Slow", labelRu: "Медленная EMA", type: "int", min: 3, max: 100, step: 1, default: 26 },
      { key: "signal", label: "Signal", labelRu: "Сигнальная EMA", type: "int", min: 2, max: 50, step: 1, default: 9 },
      {
        key: "output",
        label: "Output",
        labelRu: "Что рисовать",
        type: "choice",
        min: 0,
        max: 2,
        step: 1,
        default: 0,
        quiet: true,
        options: [
          { value: 0, label: "Histogram", labelRu: "Гистограмма" },
          { value: 1, label: "MACD line", labelRu: "Линия MACD" },
          { value: 2, label: "Signal line", labelRu: "Сигнальная линия" },
        ],
      },
    ],
  },
  {
    id: "custom.atr",
    label: "ATR",
    description: "Wilder ATR from high / low / close.",
    group: "volatility",
    pane: "stacked",
    kind: "line",
    color: "#ef5350",
    params: [{ key: "length", label: "Length", labelRu: "Период", type: "int", min: 2, max: 200, step: 1, default: 14 }],
  },
  {
    id: "custom.vol_sma",
    label: "Volume SMA",
    description: "Simple moving average of volume.",
    group: "volume",
    pane: "stacked",
    kind: "histogram",
    color: "#2677fe",
    params: [{ key: "length", label: "Length", labelRu: "Период", type: "int", min: 2, max: 500, step: 1, default: 20 }],
  },
  {
    id: "custom.rv_cc",
    label: "Realized vol · close-to-close",
    description: "Annualized standard deviation of 1-bar log returns, %. Annualized from the median bar spacing (24/7).",
    group: "volatility",
    pane: "stacked",
    kind: "line",
    color: "#7fb0ff",
    params: [{ key: "length", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 5, max: 2000, step: 1, default: 96 }],
  },
  {
    id: "custom.rv_parkinson",
    label: "Realized vol · Parkinson",
    description: "High–low estimator √(E[ln(H/L)²] / 4 ln 2), annualized %. About five times more efficient than close-to-close.",
    group: "volatility",
    pane: "stacked",
    kind: "line",
    color: "#5d9bff",
    params: [{ key: "length", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 5, max: 2000, step: 1, default: 96 }],
  },
  {
    id: "custom.rv_gk",
    label: "Realized vol · Garman–Klass",
    description: "OHLC estimator ½ ln(H/L)² − (2 ln 2 − 1) ln(C/O)², annualized %.",
    group: "volatility",
    pane: "stacked",
    kind: "line",
    color: "#a9cbff",
    params: [{ key: "length", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 5, max: 2000, step: 1, default: 96 }],
  },
  {
    id: "custom.rv_yz",
    label: "Realized vol · Yang–Zhang",
    description: "Open gap + open-to-close + Rogers–Satchell with the minimum-variance weight; drift-independent, annualized %.",
    group: "volatility",
    pane: "stacked",
    kind: "line",
    color: "#2677fe",
    params: [{ key: "length", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 5, max: 2000, step: 1, default: 96 }],
  },
  {
    id: "custom.zscore",
    label: "Price z-score",
    description: "(close − rolling mean) / rolling σ. Distance from the local mean in standard deviations.",
    group: "statistics",
    pane: "stacked",
    kind: "line",
    color: "#d2a8ff",
    params: [{ key: "length", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 5, max: 2000, step: 1, default: 50 }],
  },
  {
    id: "custom.pct_b",
    label: "Bollinger %B",
    description: "Position of the close inside mean ± k·σ bands: 0 = lower band, 1 = upper band.",
    group: "statistics",
    pane: "stacked",
    kind: "line",
    color: "#ffb020",
    params: [
      { key: "length", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 5, max: 500, step: 1, default: 20 },
      { key: "k", label: "k (σ)", labelRu: "k (σ)", type: "int", min: 1, max: 4, step: 1, default: 2 },
    ],
  },
  {
    id: "custom.hurst",
    label: "Hurst · variance ratio",
    description: "H = ½ + ln(VR) / (2 ln q) from the variance ratio of overlapping returns. q must be shorter than the window so it contains at least two q-bar returns.",
    descriptionRu: "H = ½ + ln(VR) / (2 ln q) по отношению дисперсий перекрывающихся доходностей. q должно быть меньше окна: в нём нужны хотя бы две q-барные доходности.",
    group: "statistics",
    pane: "stacked",
    kind: "line",
    color: "#56d364",
    params: [
      { key: "window", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 50, max: 5000, step: 10, default: 500 },
      { key: "q", label: "q (bars)", labelRu: "q (баров)", type: "int", min: 2, max: 64, step: 1, default: 8 },
    ],
  },
  {
    id: "custom.efficiency",
    label: "Efficiency ratio",
    description: "Kaufman: |net move| / path length over the window. 0 = noise, 1 = straight line.",
    group: "statistics",
    pane: "stacked",
    kind: "line",
    color: "#79c0ff",
    params: [{ key: "length", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 2, max: 500, step: 1, default: 20 }],
  },
  {
    id: "custom.autocorr",
    label: "Return autocorrelation",
    description: "Rolling Pearson correlation of 1-bar log returns with their lag. Positive = momentum, negative = reversal.",
    group: "statistics",
    pane: "stacked",
    kind: "line",
    color: "#f778ba",
    params: [
      { key: "window", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 20, max: 5000, step: 10, default: 200 },
      { key: "lag", label: "Lag (bars)", labelRu: "Лаг (баров)", type: "int", min: 1, max: 50, step: 1, default: 1 },
    ],
  },
  {
    id: "custom.half_life",
    label: "Mean-reversion half-life",
    description: "Ornstein–Uhlenbeck half-life of log price from AR(1): −ln 2 / ln(1 + β), in bars. Empty when the series is not mean-reverting.",
    group: "statistics",
    pane: "stacked",
    kind: "line",
    color: "#ff7b72",
    params: [{ key: "window", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 30, max: 5000, step: 10, default: 500 }],
  },
  {
    id: "custom.ret_skew",
    label: "Return skewness",
    description: "Sample-adjusted skewness of 1-bar log returns over the window.",
    group: "statistics",
    pane: "stacked",
    kind: "line",
    color: "#e3b341",
    params: [{ key: "window", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 20, max: 5000, step: 10, default: 500 }],
  },
  {
    id: "custom.ret_kurt",
    label: "Return excess kurtosis",
    description: "Sample-adjusted excess kurtosis of 1-bar log returns (0 = normal tails).",
    group: "statistics",
    pane: "stacked",
    kind: "line",
    color: "#bc8cff",
    params: [{ key: "window", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 20, max: 5000, step: 10, default: 500 }],
  },
  {
    id: "custom.amihud",
    label: "Amihud illiquidity",
    description: "Mean |log return| per $1M of notional (volume × close). Higher = thinner market.",
    group: "microstructure",
    pane: "stacked",
    kind: "line",
    color: "#ffa657",
    params: [{ key: "length", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 5, max: 2000, step: 1, default: 96 }],
  },
  {
    id: "custom.vwap_dev",
    label: "Rolling VWAP deviation",
    description: "Close vs rolling volume-weighted typical price, %.",
    group: "microstructure",
    pane: "stacked",
    kind: "line",
    color: "#7ee787",
    params: [{ key: "length", label: "Window (bars)", labelRu: "Окно (баров)", type: "int", min: 5, max: 2000, step: 1, default: 96 }],
  },
  {
    // Not computed from candles: the pane reads registered liquidation prints (Feed) and sums them per bar.
    id: "custom.liquidations",
    label: "Liquidations (registered)",
    description: "Registered forced closes per bar from Feed, longs below zero and shorts above. Covers the last hours the feed holds; bars outside that window stay empty.",
    group: "liquidations",
    pane: "stacked",
    kind: "histogram",
    color: "#e5484d",
    params: [
      {
        key: "side",
        label: "Show",
        labelRu: "Показывать",
        type: "choice",
        min: 0,
        max: 2,
        step: 1,
        default: 0,
        options: [
          { value: 0, label: "Longs and shorts", labelRu: "Лонги и шорты" },
          { value: 1, label: "Longs only", labelRu: "Только лонги" },
          { value: 2, label: "Shorts only", labelRu: "Только шорты" },
        ],
        quiet: true,
      },
    ],
  },
  {
    // Not computed from candles: the pane reads Feed /onchain/series (plan v2, stage 5А) and holds
    // each daily or hourly value on the bars inside it. BTC, ETH, SOL, ARB, BNB, TRX (stages 5А, 5В);
    // stablecoins on any coin.
    id: "custom.onchain",
    label: "On-chain",
    description: "Exchange net flow or reserves of the chart's coin (published exchange wallets on Bitcoin, Ethereum, Solana, Arbitrum, Base, BNB Chain and Tron, daily), large transfers to and from exchanges (hourly, BTC and ETH), or total stablecoin supply. Free public sources: DefiLlama, mempool.space, public RPCs.",
    group: "onchain",
    pane: "stacked",
    kind: "histogram",
    color: "#3fb950",
    params: [
      {
        key: "view",
        label: "Show",
        labelRu: "Показывать",
        type: "choice",
        min: 0,
        max: 3,
        step: 1,
        default: 0,
        options: [
          { value: 0, label: "Exchange net flow (day)", labelRu: "Чистый поток на биржи (сутки)" },
          { value: 1, label: "Exchange reserves", labelRu: "Резервы бирж" },
          { value: 2, label: "Large transfers: net to exchanges (hour)", labelRu: "Крупные переводы: нетто на биржи (час)" },
          { value: 3, label: "Stablecoin supply", labelRu: "Предложение стейблкоинов" },
        ],
      },
    ],
  },
];

export const CUSTOM_METRIC_DEFS: CustomMetricDef[] = BASE_DEFS.map((def) => ({
  ...def,
  params: [
    ...def.params,
    ...(WITH_SOURCE.has(def.id) ? [SOURCE_PARAM] : []),
    ...(NO_SMOOTH.has(def.id) ? [] : [SMOOTH_PARAM]),
  ],
}));

const BY_ID = new Map(CUSTOM_METRIC_DEFS.map((d) => [d.id, d]));

export function isCustomMetricId(id: string | null | undefined): boolean {
  const s = String(id ?? "").trim().toLowerCase();
  return s.startsWith(CUSTOM_METRIC_PREFIX);
}

export function customMetricDef(id: string | null | undefined): CustomMetricDef | undefined {
  const s = String(id ?? "").trim().toLowerCase();
  if (BY_ID.has(s)) return BY_ID.get(s);
  const m = s.match(/^(custom\.[a-z_]+)/);
  return m ? BY_ID.get(m[1]) : undefined;
}

export function defaultCustomParams(def: CustomMetricDef): Record<string, number> {
  return Object.fromEntries(def.params.map((p) => [p.key, p.default]));
}

export function mergeCustomParams(
  def: CustomMetricDef,
  raw?: Record<string, number> | null,
): Record<string, number> {
  const out = defaultCustomParams(def);
  if (!raw) return out;
  for (const p of def.params) {
    const v = raw[p.key];
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n)) continue;
    const stepped = Math.round(n / p.step) * p.step;
    out[p.key] = Math.min(p.max, Math.max(p.min, stepped));
  }
  return out;
}

export function customMetricLabel(
  id: string,
  locale: "en" | "ru" = "en",
  params?: Record<string, number> | null,
): string {
  const def = customMetricDef(id);
  if (!def) {
    return id.replace(/_/g, " ");
  }
  const merged = mergeCustomParams(def, params);
  const bits = def.params
    .filter((p) => !p.quiet || merged[p.key] !== p.default)
    .map((p) => {
      const v = merged[p.key];
      if (p.type === "choice") {
        const opt = p.options?.find((o) => o.value === v);
        return opt ? (opt.label) : String(v);
      }
      return p.key === "smooth" ? `~${v}` : String(v);
    });
  const name =
    locale === "ru"
      ? (
          {
            "custom.rsi": "RSI",
            "custom.log_return_x": "Лог-доходность X",
            "custom.sma": "SMA",
            "custom.vwap": "VWAP (сессия)",
            "custom.ema": "EMA",
            "custom.macd": "MACD",
            "custom.atr": "ATR",
            "custom.vol_sma": "SMA объёма",
            "custom.rv_cc": "Реализ. волатильность · close-to-close",
            "custom.rv_parkinson": "Реализ. волатильность · Паркинсон",
            "custom.rv_gk": "Реализ. волатильность · Гарман–Класс",
            "custom.rv_yz": "Реализ. волатильность · Янг–Чжан",
            "custom.zscore": "Z-оценка цены",
            "custom.pct_b": "Bollinger %B",
            "custom.hurst": "Херст · variance ratio",
            "custom.efficiency": "Коэффициент эффективности",
            "custom.autocorr": "Автокорреляция доходностей",
            "custom.half_life": "Полупериод возврата к среднему",
            "custom.ret_skew": "Асимметрия доходностей",
            "custom.ret_kurt": "Эксцесс доходностей",
            "custom.amihud": "Неликвидность Амихуда",
            "custom.vwap_dev": "Отклонение от VWAP",
          } as Record<string, string>
        )[def.id] ?? def.label
      : def.label;
  return bits.length ? `${name} ${bits.join(",")}` : name;
}

export function customMetricSpecs(): MetricSpec[] {
  return CUSTOM_METRIC_DEFS.map((d) => ({
    id: d.id,
    family: d.group,
    label: d.label,
    description: d.description,
    column: d.id,
    feature_key: d.id,
    field_path: [],
    default_render: d.kind,
    scale: null,
    unit: null,
  }));
}

export function defaultCustomLayout(def: CustomMetricDef): MetricLayoutMode {
  return def.pane === "overlay" ? "overlay" : "stacked";
}

export function customParamLabel(p: CustomMetricParamDef, locale: "en" | "ru" = "en"): string {
  return locale === "ru" ? (p.labelRu ?? p.label) : p.label;
}

export function customOptionLabel(o: CustomMetricParamOption, locale: "en" | "ru" = "en"): string {
  return locale === "ru" ? (o.labelRu ?? o.label) : o.label;
}
