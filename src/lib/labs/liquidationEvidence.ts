import type { LiquidationHorizon } from "./types";

type Scenario = {
  symbol: string;
  side: "long" | "short";
  leverage: number;
  entry?: number | null;
  stop?: number | null;
  maintenance_margin: number;
  closing_fee: number;
};

/** Entry and stop are from the submitted request, not the live controls or
 * the server's fallback entry (last close). */
export function liquidationDraftChanged(submitted: Scenario, draft: Scenario) {
  return submitted.symbol !== draft.symbol || submitted.side !== draft.side || submitted.leverage !== draft.leverage ||
    (submitted.entry ?? null) !== (draft.entry ?? null) || (submitted.stop ?? null) !== (draft.stop ?? null) ||
    submitted.maintenance_margin !== draft.maintenance_margin || submitted.closing_fee !== draft.closing_fee;
}

export function liquidationNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? (value === 0 ? 0 : value) : null;
}

export function liquidationProbability(value: unknown): number | null {
  const n = liquidationNumber(value);
  return n !== null && n >= 0 && n <= 1 ? n : null;
}

export function liquidationPercent(value: unknown, digits = 2) {
  const p = liquidationProbability(value);
  if (p === null) return "—";
  const percentage = p * 100;
  if (p > 0 && percentage < 10 ** -digits) return `<${(10 ** -digits).toFixed(digits)}%`;
  return `${percentage.toFixed(digits)}%`;
}

export function liquidationPaths(value: unknown) {
  const n = liquidationNumber(value);
  return n !== null && Number.isSafeInteger(n) && n > 0 ? n.toLocaleString("en-US") : "—";
}

/** Join by the returned leverage itself; neither ordering nor coverage from
 * another horizon is evidence of this cell. */
export function leverageCell(horizon: LiquidationHorizon, leverage: number) {
  const point = horizon.leverage_grid?.find((row) => row.leverage === leverage);
  return liquidationProbability(point?.p_liquidation);
}

export function liquidationLeverages(horizons: readonly LiquidationHorizon[]) {
  return [...new Set(horizons.flatMap((h) => (h.leverage_grid ?? []).flatMap((point) =>
    Number.isFinite(point.leverage) && point.leverage > 0 ? [point.leverage] : [])))].sort((a, b) => a - b);
}

/** Never connect a line across a horizon we could not estimate. */
export function liquidationProbabilityRuns(values: readonly unknown[]) {
  const out: { index: number; value: number }[][] = [];
  let segment: typeof out[number] = [];
  values.forEach((value, index) => {
    const p = liquidationProbability(value);
    if (p === null) { if (segment.length) out.push(segment); segment = []; }
    else segment.push({ index, value: p });
  });
  if (segment.length) out.push(segment);
  return out;
}

export const liquidationQuote = (symbol: string) => symbol.match(/(USDT|USDC)$/)?.[1] ?? null;

export function liquidationUtc(value: unknown) {
  const ms = liquidationNumber(value);
  if (ms === null || ms <= 0 || ms > Date.UTC(9999, 11, 31, 23, 59, 59, 999)) return null;
  return `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}
