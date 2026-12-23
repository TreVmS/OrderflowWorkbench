export type ModelValidity = {
  status: string;
  last_verdict?: string;
  checked_at: string | null;
  next_due: string | null;
  report: Record<string, number | string | boolean | number[] | null> | null;
};

export type LabsQuota = { monthly_limit: number; used: number; remaining: number };

export type FhsSummary = {
  bars: number;
  seasonal_profile: boolean;
  garch: { alpha: number; beta: number; persistence: number; half_life_bars: number | null };
  current_vol_5m: number;
  long_run_vol_5m: number;
};

export type LabsInput = { source: string; bars: number; first?: number | null; last?: number | null; gaps?: number };

export type VarLevel = { confidence: number; var_pct: number; es_pct: number; var: number; es: number; intrahorizon_var_pct: number; intrahorizon_var: number };
export type VarHorizon = {
  horizon: string;
  steps: number;
  paths: number;
  levels: VarLevel[];
  p_budget_breach_close?: number;
  p_budget_breach_any_time?: number;
  histogram: { edges_pct: number[]; counts: number[] };
  p_loss: number;
  expected_pct: number;
};
export type VarResult = {
  symbol: string;
  model: FhsSummary;
  price: number;
  as_of: number;
  side: "long" | "short";
  notional: number;
  horizons: VarHorizon[];
  input: LabsInput;
  version: string;
  validity?: ModelValidity;
  plan: string;
  quota: LabsQuota;
};

export type LeverageRow = { leverage: number; liquidation_price: number; p_liquidation: number };
export type LiquidationHorizon = {
  horizon: string;
  paths: number;
  p_liquidation: number;
  distance_sigma: number;
  p_stop?: number;
  leverage_grid: LeverageRow[];
  max_leverage_p1: number | null;
  max_leverage_p5: number | null;
};
export type LiquidationRiskResult = {
  symbol: string;
  model: FhsSummary;
  price: number;
  as_of: number;
  side: "long" | "short";
  entry: number;
  leverage: number;
  maintenance_margin: number;
  closing_fee: number;
  liquidation_price: number;
  distance_pct: number;
  horizons: LiquidationHorizon[];
  input: LabsInput;
  version: string;
  validity?: ModelValidity;
  plan: string;
  quota: LabsQuota;
};

export type CalibrationHorizon =
  | { anchors: number; status: "insufficient_data" }
  | { anchors: number; status: "ok"; coverage_50: number; coverage_90: number; breach_left_5: number; breach_right_5: number; touch_brier: number; kupiec_left_p: number | null };
export type CalibrationResult = { symbol: string; engine: string; input: LabsInput; horizons: Record<string, CalibrationHorizon>; method: string };

export type BacktestCheckResult = {
  observations: number;
  mean_return: number;
  volatility: number;
  sharpe: number;
  sharpe_annualized: number;
  skewness: number;
  kurtosis: number;
  total_return_log: number;
  max_drawdown_log: number;
  hit_rate: number;
  psr: number;
  min_track_record: number | null;
  track_record_sufficient: boolean;
  trials: number;
  deflated_benchmark_sharpe_annualized: number;
  dsr: number;
  sharpe_ci95: [number, number];
  max_drawdown_p95_log: number;
  bootstrap: { method: string; mean_block: number; samples: number };
  overfitting?: { pbo: number; splits: number; combinations: number; median_logit: number };
  verdict: "evidence" | "not_after_deflation" | "short_track_record" | "no_evidence";
  version: string;
  validity?: ModelValidity;
  plan: string;
  quota: LabsQuota;
};

export type FundingCarryVenue = {
  venue: string;
  available: boolean;
  reason?: string;
  interval_hours: number | null;
  interval_source?: string | null;
  next_funding_time?: number | null;
  settlements: number;
  last_rate?: number;
  last_settled_at?: number | null;
  mean_3d_rate?: number;
  forecast_rate?: number;
  forecast_bp_per_interval?: number;
  forecast_bp_per_day?: number;
  annualized?: number;
  settlements_per_year?: number;
  position_carry_per_day?: number | null;
  position_carry_next_settlement?: number | null;
  check?: { blend: number; last: number; zero: number; forecasts: number; blend_beats_last: boolean } | null;
};

export type FundingCarryResult = {
  symbol: string;
  side: "long" | "short";
  notional: number;
  version: string;
  validity?: ModelValidity;
  venues: FundingCarryVenue[];
  best_venue: string | null;
  method: string;
  input: string;
};

export type TradePlanRow = {
  take: number;
  r_multiple: number;
  p_take: number | null;
  p_stop: number | null;
  p_timeout: number | null;
  expected_r: number | null;
  breakeven_p_take?: number;
  ambiguous_share?: number;
  curve?: { steps: number[]; take: number[]; stop: number[] };
  steps_to_take?: { p25: number; p50: number; p75: number };
  steps_to_stop?: { p25: number; p50: number; p75: number };
  r_quantiles?: { p05: number; p25: number; p50: number; p75: number; p95: number };
};

export type TradePlanResult = {
  symbol: string;
  horizon: string;
  horizon_steps: number;
  side: "long" | "short";
  price: number;
  as_of: number;
  entry: number;
  stop: number;
  take: number | null;
  entry_type: "market" | "limit" | "breakout";
  p_fill: number;
  fill_steps?: { p25: number; p50: number; p75: number };
  risk_pct: number;
  fee: number;
  paths: number;
  /** HTTP billing plan; older direct model replays may contain the outcome here. */
  plan?: string | TradePlanRow;
  scenario_outcome?: TradePlanRow;
  grid: TradePlanRow[];
  best_grid_take: number | null;
  model: FhsSummary;
  input: LabsInput;
  plan_code?: string;
  quota: LabsQuota;
  version: string;
  validity?: ModelValidity;
};

export type ReliabilityReport =
  | { status: "insufficient_data"; n: number }
  | { status: "ok"; n: number; ece_pp: number; max_gap_pp: number; brier: number; mean_predicted: number; mean_observed: number; bins: { bin: [number, number]; n: number; predicted: number; observed: number }[] };

export type TradePlanCalibration = { symbol: string; engine: string; input: LabsInput; horizons: Record<string, ReliabilityReport>; method: string };

export type VolPoint = { horizon_pct: number; annualized_pct: number };
export type VolHorizon = {
  horizon: string;
  steps: number;
  garch: VolPoint;
  realized_trailing: VolPoint | null;
  har?: VolPoint & { low: VolPoint; high: VolPoint };
  fit?: { r2: number; anchors: number; pooled: boolean; coefficients: Record<string, number> };
};
export type VolHoldout =
  | { status: "insufficient_data"; anchors?: number }
  | { status: "ok"; anchors: number; qlike_har: number; qlike_garch: number; improvement: number | null; t_stat: number | null; har_wins: number; bias_har: number; bias_garch: number; start: number; end: number };
export type VolatilityResult = {
  symbol: string;
  version: string;
  validity?: ModelValidity;
  price: number;
  as_of: number;
  bars: number;
  seasonal_profile: boolean;
  horizons: VolHorizon[];
  holdout: Record<string, VolHoldout>;
  input: LabsInput;
  implied?: {
    error?: string;
    spot?: number | null;
    expiries?: { expiry: string; days: number; atm_iv_pct: number; strike_distance: number }[];
    points?: Record<string, { atm_iv_pct: number; interpolated: boolean; nearest_expiry?: string }>;
    realized_7d_pct?: number | null;
    har_24h_pct?: number | null;
    spread_1d_pts?: number | null;
    spread_7d_pts?: number | null;
  };
};

export type BetaRow = {
  symbol: string;
  coverage: number;
  cluster: number;
  beta: number | null;
  beta_se: number | null;
  corr: number;
  r2: number;
  vol_ann_pct: number;
  idio_vol_ann_pct: number;
  beta_up: number | null;
  beta_down: number | null;
  beta_calm: number | null;
  beta_stress: number | null;
  corr_calm: number | null;
  corr_stress: number | null;
};
export type MarketStructureResult = {
  status: "ok" | "warming";
  version: string;
  validity?: ModelValidity;
  panel_age_s: number | null;
  universe: number;
  loaded: number;
  window: string;
  resolution: string;
  detail?: string;
  as_of?: number;
  observations?: number;
  symbols?: string[];
  matrix?: number[][];
  betas?: BetaRow[];
  clusters?: { id: number; members: string[] }[];
  cluster_rho?: number;
  stability?: { pairs: { day: number; ari: number | null; corr_rank: number | null; symbols: number }[]; mean_ari: number | null; mean_corr_rank: number | null };
  mean_corr_to_btc?: number | null;
  mean_pairwise_corr?: number;
  evidence?: {
    version: 1;
    grid_intervals: number;
    gap_fill: "zero";
    series: { symbol: string; observed_returns: number; zero_filled_returns: number; correlation_defined: boolean }[];
    pairwise_pairs: number;
    mean_pairwise_corr: number | null;
    btc_pairs: number;
    mean_corr_to_btc: number | null;
  };
  rolling?: { symbol: string; window?: string; points: { t: number; beta: number | null; beta_se: number | null; corr: number | null }[] };
};

export type SeasonRow = { n: number; effect: number | null; low: number | null; high: number | null; p: number | null; q: number | null; significant: boolean };
export type SeasonalityResult = {
  symbol: string;
  version: string;
  validity?: ModelValidity;
  input: LabsInput;
  days: number;
  complete_days: Record<string, number>;
  tests: number;
  passed: number;
  q: number;
  base_p_up: number | null;
  hour: Record<string, (SeasonRow & { hour: number })[]>;
  hour_up: (SeasonRow & { hour: number; p_up: number | null; edge_pp: number | null })[];
  weekday: Record<string, (SeasonRow & { weekday: number })[]>;
};
