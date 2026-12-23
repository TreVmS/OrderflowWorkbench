export type OpenInterestPoint = {
  ts?: string | number | null;
  timestamp?: number | null;
  open_interest_value?: number | null;
};

export type LiveDerivatives = {
  as_of?: string | null;
  open_interest_value?: number | null;
  open_interest_as_of?: string | null;
  open_interest_sources?: number | null;
  open_interest_expected_sources?: number | null;
  funding_rate?: number | null;
  next_funding_time?: string | null;
  mark_price?: number | null;
  index_price?: number | null;
  basis?: number | null;
};

export type DerivativesPayload = {
  oi: OpenInterestPoint[];
  basis: Record<string, unknown>[];
  funding: Record<string, unknown>[];
  live?: LiveDerivatives | null;
};

export const OPEN_INTEREST_MAX_AGE_MS = 15 * 60_000;
const OPEN_INTEREST_MAX_FUTURE_SKEW_MS = 60_000;

export function pointTimestamp(point: OpenInterestPoint | undefined): number | null {
  if (!point) return null;
  const raw = point.ts ?? point.timestamp;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw !== "string") return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function liveOpenInterestTimestamp(live: LiveDerivatives | null | undefined): number | null {
  const raw = live?.open_interest_as_of;
  if (typeof raw !== "string") return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isLiveOpenInterestFresh(
  live: LiveDerivatives | null | undefined,
  now = Date.now(),
  maxAgeMs = OPEN_INTEREST_MAX_AGE_MS,
): boolean {
  const value = live?.open_interest_value;
  const at = liveOpenInterestTimestamp(live);
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || at == null) return false;
  const age = now - at;
  return age >= -OPEN_INTEREST_MAX_FUTURE_SKEW_MS && age <= maxAgeMs;
}

export function currentOpenInterest(
  live: LiveDerivatives | null | undefined,
  history: OpenInterestPoint[],
  now = Date.now(),
): { value: number | null; at: number | null; live: boolean } {
  if (isLiveOpenInterestFresh(live, now)) {
    return { value: live?.open_interest_value ?? null, at: liveOpenInterestTimestamp(live), live: true };
  }
  const last = history.at(-1);
  const value = last?.open_interest_value;
  return {
    value: typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null,
    at: pointTimestamp(last),
    live: false,
  };
}

/** Compare against the closest stored point at or before one hour before `currentAt`. */
export function oneHourOpenInterestChange(
  history: OpenInterestPoint[],
  currentAt: number | null,
  currentValue: number | null,
  maxBaselineGapMs = OPEN_INTEREST_MAX_AGE_MS,
): number | null {
  if (currentAt == null || currentValue == null || !Number.isFinite(currentValue) || currentValue <= 0) return null;
  const target = currentAt - 60 * 60_000;
  let previousAt: number | null = null;
  let previousValue: number | null = null;
  for (const point of history) {
    const at = pointTimestamp(point);
    const value = point.open_interest_value;
    if (at == null || at > target || typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    if (previousAt == null || at > previousAt) {
      previousAt = at;
      previousValue = value;
    }
  }
  if (previousAt == null || previousValue == null || target - previousAt > maxBaselineGapMs) return null;
  return (currentValue / previousValue - 1) * 100;
}

export function openInterestAgeMinutes(at: number | null, now = Date.now()): number | null {
  if (at == null || !Number.isFinite(at)) return null;
  return Math.max(0, Math.floor((now - at) / 60_000));
}
