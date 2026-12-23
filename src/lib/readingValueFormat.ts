/** Typed formatting + semantics for dashboard ML readings. */

export type ReadingValueKind =
  | "probability"
  | "percent"
  | "volatility"
  | "bars"
  | "signed"
  | "scalar"
  | "state";

export type ReadingSemantic = "high" | "moderate" | "low" | "neutral" | "pos" | "neg";

const PROB_IDS = new Set([
  "hmm.state_probabilities.bull",
  "hmm.state_probabilities.range",
  "hmm.state_probabilities.bear",
  "hmm.confidence",
  "hmm.p_stay_next_bar",
  "hmm.p_transition",
  "hsmm.state_probabilities.bull",
  "hsmm.state_probabilities.range",
  "hsmm.state_probabilities.bear",
  "hsmm.confidence",
  "hsmm.state_certainty",
  "hsmm.p_stay_next_bar",
  "hsmm.p_transition",
  "fsae.confidence",
  "vol.vol_percentile",
  "vol.prob_vol_increase",
  "vol.prob_vol_decrease",
  "context.vol_percentile",
  "context.p_stay_next_bar",
  "context.cascade_probability",
  "context.transition_probability",
  "context.market_stress",
  "prob.cascade_probability",
  "prob.market_instability",
  "prob.market_stress",
  "prob.confidence",
  "forecast.ensemble.confidence",
  "forecast.ensemble.model_agreement",
  "forecast.predicted_prob",
  "forecast.direction_prob.up",
  "forecast.direction_prob.down",
  "forecast.direction_prob.flat",
  "ampps.p_bull",
  "ampps.p_range",
  "ampps.p_bear",
  "nsde.strength",
  "nsde.direction_confidence",
]);

const VOL_IDS = new Set([
  "vol.vol_level",
  "vol.expected_vol_h6",
  "vol.vol_forecast_p50",
  "vol.vol_of_vol",
  "context.volatility_level",
  "context.expected_volatility",
  "prob.expected_volatility",
  "fsae.distance_from_spot_vol",
  "nsde.relative_to_expected_vol",
]);

const BARS_IDS = new Set([
  "hmm.state_age_bars",
  "context.state_age_bars",
  "hsmm.state_age_bars",
  "hsmm.remaining_duration_bars",
  "hsmm.expected_duration_bars",
  "ampps.transition_bars",
]);

const SIGNED_IDS = new Set([
  "context.directional_bias",
  "prob.directional_bias",
  "nsde.move_z",
]);

const STATE_IDS = new Set(["vol.state_label", "ampps.current_range"]);
const AMPPS_RANGE_LABELS = ["lower", "low", "mid", "high", "upper"] as const;

const DESCRIPTIONS: Record<string, string> = {
  "hmm.state_probabilities.bull": "Posterior probability of the bull regime.",
  "hmm.state_probabilities.range": "Posterior probability of the range regime.",
  "hmm.state_probabilities.bear": "Posterior probability of the bear regime.",
  "hmm.entropy": "Uncertainty of the regime posterior.",
  "hmm.confidence": "Calibrated confidence of regime inference.",
  "hmm.p_stay_next_bar": "Probability the regime persists into the next bar.",
  "hmm.state_age_bars": "Bars already spent in the current regime.",
  "hmm.p_transition": "Probability of leaving the current regime.",
  "hsmm.state_probabilities.bull": "HSMM posterior probability of the bull regime.",
  "hsmm.state_probabilities.range": "HSMM posterior probability of the range regime.",
  "hsmm.state_probabilities.bear": "HSMM posterior probability of the bear regime.",
  "hsmm.entropy": "Uncertainty of the HSMM regime posterior.",
  "hsmm.confidence": "P(MAP state) from the live occupancy filter.",
  "hsmm.state_certainty": "Blend of MAP probability and inverse entropy.",
  "hsmm.p_stay_next_bar": "Probability the HSMM regime persists into the next bar.",
  "hsmm.state_age_bars": "Bars already spent in the current HSMM regime.",
  "hsmm.p_transition": "Probability of leaving the current HSMM regime.",
  "hsmm.remaining_duration_bars": "Expected remaining sojourn in bars (truncated NegBin).",
  "hsmm.expected_duration_bars": "Expected total duration of the current sojourn.",
  "fsae.confidence": "Confidence of the anomaly surface.",
  "fsae.anomaly_score": "Primary anomaly score at spot.",
  "fsae.distance_from_spot_vol": "Vol-normalized distance from spot to peak anomaly.",
  "fsae.peak_anomaly_score": "Peak anomaly score on the price grid.",
  "vol.vol_level": "Identified volatility level.",
  "vol.vol_percentile": "Vol level vs recent history.",
  "vol.expected_vol_h6": "Short-horizon expected volatility.",
  "vol.vol_forecast_p50": "Median volatility forecast.",
  "vol.prob_vol_increase": "Probability volatility rises over the horizon.",
  "vol.prob_vol_decrease": "Probability volatility falls over the horizon.",
  "vol.vol_of_vol": "Volatility-of-volatility diagnostic.",
  "context.volatility_level": "Observed volatility level from market context.",
  "context.vol_percentile": "Observed vol percentile in market context.",
  "context.expected_volatility": "Inferred expected volatility.",
  "context.p_stay_next_bar": "Regime persistence for the next bar.",
  "context.event_intensity": "Event intensity from market context.",
  "context.cascade_probability": "Probability of a cascade event.",
  "context.state_age_bars": "Bars in the current regime.",
  "context.transition_probability": "Regime transition probability.",
  "context.market_stress": "Composite market stress.",
  "context.directional_bias": "Directional lean of the market.",
  "prob.cascade_probability": "Probability of a liquidation/event cascade.",
  "prob.event_intensity": "Hawkes process event intensity.",
  "prob.regime_entropy": "Entropy of the meta-regime ensemble.",
  "prob.market_instability": "Composite market instability.",
  "prob.market_stress": "Conditions engine stress score.",
  "prob.confidence": "Conditions confidence.",
  "forecast.ensemble.confidence": "Ensemble forecast confidence.",
  "forecast.ensemble.model_agreement": "Cross-model agreement score.",
  "forecast.predicted_prob": "Directional lean toward up.",
  "forecast.direction_prob.up": "Probability of upward move.",
  "forecast.direction_prob.down": "Probability of downward move.",
  "forecast.direction_prob.flat": "Probability of flat move.",
  "forecast.return_quantiles.p50": "Median horizon return.",
  "forecast.band_width": "Width of the uncertainty band.",
  "ampps.current_range": "Quantized location bin of the current bar (0=lower, 1=low, 2=mid, 3=high, 4=upper). Not a price corridor and not a forecast horizon.",
  "ampps.entropy": "Predictive entropy of the range distribution at the primary horizon (h=6).",
  "ampps.transition_bars": "Expected bars until the next location-bin change.",
  "ampps.p_bull": "Collapsed P(bull) at the primary horizon (h=6).",
  "ampps.p_range": "Collapsed P(range) at the primary horizon (h=6).",
  "ampps.p_bear": "Collapsed P(bear) at the primary horizon (h=6).",
  "ampps.h1.p_bull": "Collapsed P(bull) at horizon 1 bar.",
  "ampps.h3.p_bull": "Collapsed P(bull) at horizon 3 bars.",
  "ampps.h6.p_bull": "Collapsed P(bull) at horizon 6 bars.",
  "ampps.h12.p_bull": "Collapsed P(bull) at horizon 12 bars.",
  "ampps.h24.p_bull": "Collapsed P(bull) at horizon 24 bars.",
  "ampps.h1.p_range": "Collapsed P(range) at horizon 1 bar.",
  "ampps.h3.p_range": "Collapsed P(range) at horizon 3 bars.",
  "ampps.h6.p_range": "Collapsed P(range) at horizon 6 bars.",
  "ampps.h12.p_range": "Collapsed P(range) at horizon 12 bars.",
  "ampps.h24.p_range": "Collapsed P(range) at horizon 24 bars.",
  "ampps.h1.p_bear": "Collapsed P(bear) at horizon 1 bar.",
  "ampps.h3.p_bear": "Collapsed P(bear) at horizon 3 bars.",
  "ampps.h6.p_bear": "Collapsed P(bear) at horizon 6 bars.",
  "ampps.h12.p_bear": "Collapsed P(bear) at horizon 12 bars.",
  "ampps.h24.p_bear": "Collapsed P(bear) at horizon 24 bars.",
  "nsde.strength": "Probability the next move is strong.",
  "nsde.direction_confidence": "Direction confidence when move is strong.",
  "nsde.move_z": "Z-score magnitude of the move forecast.",
  "nsde.absolute_magnitude": "Absolute return magnitude.",
  "nsde.relative_to_expected_vol": "Move size relative to expected volatility.",
};

export function readingValueKind(id: string, unit?: string | null, scale?: string | null): ReadingValueKind {
  if (STATE_IDS.has(id) || id === "ampps.current_range") return "state";
  if (BARS_IDS.has(id) || unit === "bars") return "bars";
  if (SIGNED_IDS.has(id)) return "signed";
  if (VOL_IDS.has(id) || /volatility|vol_level|expected_vol|vol_forecast/.test(id)) {
    return "volatility";
  }
  if (
    PROB_IDS.has(id) ||
    unit === "probability" ||
    scale === "0-1" ||
    /\.(confidence|agreement|prob_|p_|probability)/.test(id)
  ) {
    return "probability";
  }
  if (/bias|return_quantiles|fair_value_deviation/.test(id)) return "signed";
  if (/percent/.test(id)) return "percent";
  return "scalar";
}

export function readingDescription(id: string, catalogDesc?: string | null): string {
  return DESCRIPTIONS[id] ?? catalogDesc ?? "";
}

export function formatReadingValue(
  id: string,
  value: number | null | undefined,
  opts?: { unit?: string | null; scale?: string | null },
): string {
  if (value == null || Number.isNaN(value)) return "—";
  const kind = readingValueKind(id, opts?.unit, opts?.scale);

  switch (kind) {
    case "probability":
      return `${(value * 100).toFixed(2)}%`;
    case "percent":
      return `${(Math.abs(value) <= 1 ? value * 100 : value).toFixed(2)}%`;
    case "volatility": {
      // Most vol readings are decimal returns (0.01 = 1%).
      const pct = Math.abs(value) <= 2 ? value * 100 : value;
      return `${pct.toFixed(2)}%`;
    }
    case "bars": {
      if (Math.abs(value) >= 1000) {
        return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k bars`;
      }
      return `${Math.round(value)} bars`;
    }
    case "signed": {
      if (/move_z|_z$|zscore/.test(id)) {
        const sign = value > 0 ? "+" : "";
        return `${sign}${value.toFixed(2)}`;
      }
      const pct = Math.abs(value) < 0.2 ? value * 100 : value;
      const sign = pct > 0 ? "+" : "";
      return `${sign}${pct.toFixed(2)}%`;
    }
    case "state": {
      if (id === "ampps.current_range") {
        const k = Math.round(value);
        const lab = AMPPS_RANGE_LABELS[k];
        return lab ? `${k} · ${lab}` : String(k);
      }
      return String(value);
    }
    default: {
      const abs = Math.abs(value);
      if (abs >= 1000) return `${(value / 1000).toFixed(1)}k`;
      if (abs >= 10) return value.toFixed(2);
      if (abs >= 1) return value.toFixed(3);
      if (abs >= 0.01) return value.toFixed(4);
      return value.toFixed(4);
    }
  }
}

export function formatReadingDelta(
  id: string,
  current: number | null | undefined,
  previous: number | null | undefined,
  opts?: { unit?: string | null; scale?: string | null },
): { text: string; dir: "up" | "down" | "flat" } | null {
  if (current == null || previous == null || Number.isNaN(current) || Number.isNaN(previous)) {
    return null;
  }
  const kind = readingValueKind(id, opts?.unit, opts?.scale);
  const delta = current - previous;
  if (Math.abs(delta) < 1e-12) return { text: "·", dir: "flat" };

  const dir: "up" | "down" = delta > 0 ? "up" : "down";
  const arrow = dir === "up" ? "↑" : "↓";

  if (kind === "probability") {
    return { text: `${arrow} ${(Math.abs(delta) * 100).toFixed(1)}%`, dir };
  }
  if (kind === "volatility" || kind === "signed" || kind === "percent") {
    const scale = Math.abs(current) <= 2 && Math.abs(previous) <= 2 ? 100 : 1;
    return { text: `${arrow} ${(Math.abs(delta) * scale).toFixed(1)}%`, dir };
  }
  if (kind === "bars") {
    return { text: `${arrow} ${Math.abs(Math.round(delta))}`, dir };
  }
  if (kind === "state") {
    return { text: `${arrow} ${Math.abs(Math.round(delta))}`, dir };
  }
  return { text: `${arrow} ${Math.abs(delta).toFixed(3)}`, dir };
}

/** Semantic band for probability-like / signed readings. */
export function readingSemantic(
  id: string,
  value: number | null | undefined,
  opts?: { unit?: string | null; scale?: string | null },
): ReadingSemantic {
  if (value == null || Number.isNaN(value)) return "neutral";
  const kind = readingValueKind(id, opts?.unit, opts?.scale);

  if (kind === "signed") {
    if (value > 0.0005) return "pos";
    if (value < -0.0005) return "neg";
    return "neutral";
  }

  if (kind === "probability") {
    // Confidence / agreement / strength: magnitude.
    if (/confidence|agreement|strength/.test(id)) {
      if (value >= 0.8) return "high";
      if (value >= 0.55) return "moderate";
      return "low";
    }
    // Stress / cascade / leave: elevated is warning.
    if (/stress|cascade|instability|p_transition|leave|prob_vol_increase/.test(id)) {
      if (value >= 0.65) return "neg";
      if (value >= 0.35) return "moderate";
      return "low";
    }
    // Generic probability magnitude.
    if (value >= 0.7) return "high";
    if (value >= 0.4) return "moderate";
    return "low";
  }

  return "neutral";
}

export function semanticDotClass(sem: ReadingSemantic): string {
  switch (sem) {
    case "high":
    case "pos":
      return "bg-emerald-400/80";
    case "moderate":
      return "bg-amber-400/70";
    case "low":
      return "bg-gray-500";
    case "neg":
      return "bg-rose-400/80";
    default:
      return "bg-gray-600";
  }
}

export function semanticLabel(sem: ReadingSemantic): string {
  switch (sem) {
    case "high":
      return "HIGH";
    case "moderate":
      return "MODERATE";
    case "low":
      return "LOW";
    case "pos":
      return "POS";
    case "neg":
      return "NEG";
    default:
      return "";
  }
}
