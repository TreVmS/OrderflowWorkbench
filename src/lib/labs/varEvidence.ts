import type { VarHorizon } from "./types";

export const VAR_CONFIDENCE = [0.95, 0.99] as const;

/** Levels are named by the API, not assigned by their array position.
 * An ambiguous duplicate is not evidence for the requested confidence. */
export function namedVarLevel(row: VarHorizon | undefined, confidence: (typeof VAR_CONFIDENCE)[number]) {
  const matches = Array.isArray(row?.levels) ? row.levels.filter((level) => level?.confidence === confidence) : [];
  return matches?.length === 1 ? matches[0] : undefined;
}

/** The current wire counts all simulated outcomes. Reject an incomplete shape
 * rather than renormalising its partial sample into a complete distribution. */
export function completeVarHistogram({ histogram, paths }: VarHorizon) {
  const counts = histogram?.counts, edges = histogram?.edges_pct;
  if (!Number.isSafeInteger(paths) || paths <= 0 || !Array.isArray(counts) || !Array.isArray(edges) || !counts.length || edges.length !== counts.length + 1 ||
      !counts.every((n) => Number.isSafeInteger(n) && n >= 0) ||
      !edges.every((x, i) => Number.isFinite(x) && (i === 0 || x > edges[i - 1])) ||
      counts.reduce((sum, n) => sum + n, 0) !== paths) return null;
  return { counts, edges, paths };
}

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const percentage = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 3 });

/** Loss magnitudes are signed. A negative result is a gain at that quantile;
 * taking Math.abs would present that gain as a modeled loss. */
export const varMoney = (value: number | null | undefined) => value != null && Number.isFinite(value)
  ? money.format(value === 0 ? 0 : value) : "—";
export const varPercentagePoints = (value: number | null | undefined) => value != null && Number.isFinite(value)
  ? percentage.format(value === 0 ? 0 : value / 100) : "—";
export const varProbability = (value: number | null | undefined) => value != null && Number.isFinite(value) && value >= 0 && value <= 1
  ? percentage.format(value === 0 ? 0 : value) : "—";

export function budgetShare(budget: number | null, notional: number | undefined): number | null {
  if (budget === null || notional === undefined || !Number.isFinite(budget) || budget <= 0 || !Number.isFinite(notional) || notional <= 0) return null;
  const share = (budget / notional) * 100;
  return Number.isFinite(share) ? share : null;
}
