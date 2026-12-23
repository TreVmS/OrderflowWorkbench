/** Maximum age at which an orderflow event is presented as current. */
export const LIVE_DATA_MAX_AGE_MS = 15_000;

export function isRecentEvent(at: number | null, now: number, maxAge = LIVE_DATA_MAX_AGE_MS): boolean {
  if (at == null || !Number.isFinite(at) || !Number.isFinite(now) || !Number.isFinite(maxAge) || maxAge < 0) return false;
  const age = now - at;
  return age >= 0 && age <= maxAge;
}
