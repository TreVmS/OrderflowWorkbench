// Guide levels (the dotted lines a pane draws by default). They are needed on the Chart startup path,
// while the indicator cards in indicatorGuide.ts (about 30 KB of text) are not, so the levels live here
// and indicatorGuide.test.ts checks that both agree.

const OWN_LEVELS: Record<string, number[]> = {
  "custom.rsi": [70, 50, 30],
  "custom.macd": [0],
  "custom.log_return_x": [0],
  "custom.zscore": [2, 0, -2],
  "custom.pct_b": [1, 0.5, 0],
  "custom.hurst": [0.5],
  "custom.efficiency": [0.6, 0.3],
  "custom.autocorr": [0],
  "custom.ret_skew": [0],
  "custom.ret_kurt": [0],
  "custom.vwap_dev": [0],
  "custom.liquidations": [0],
  "custom.onchain": [0],
};

/** Same order as the keyword cards in indicatorGuide.ts: the first match wins, also when it has no levels. */
const KEYWORD_LEVELS: [RegExp, number[]][] = [
  [/funding/, [0]],
  [/liquidat/, []],
  [/open_interest|(^|[_.])oi([_.]|$)/, []],
  [/cvd|delta/, []],
  [/rsi/, [70, 50, 30]],
  [/macd/, [0]],
  [/atr/, []],
  [/hurst|dfa/, [0.5]],
  [/zscore|z_score/, [2, 0, -2]],
  [/realized_vol|vol_level|volatility|vol_of_vol|expected_vol|vol_forecast|band_width/, []],
  [/volume/, []],
  [/state_probabilities|p_bull|p_bear|p_range|\.bull$|\.bear$|\.range$/, [0.6, 0.4]],
];

/** Levels drawn when the user has not set their own. */
export function defaultLevels(id: string): number[] {
  const key = id.toLowerCase();
  const own = OWN_LEVELS[key];
  if (own) return own;
  return KEYWORD_LEVELS.find(([test]) => test.test(key))?.[1] ?? [];
}

/** Levels an instance draws: its own list when set (an empty list hides them), else the card's. */
export function instanceLevels(metricId: string, own: number[] | undefined): number[] {
  return own ?? defaultLevels(metricId);
}
