import type { TradePlanRow } from "./types";

type TradePlanInputs = {
  symbol: string; side: "long" | "short"; entry_pct?: number | null;
  stop_pct?: number | null; take_pct?: number | null; horizon: string;
};

export const changedTradePlan = (old: TradePlanInputs, draft: TradePlanInputs) => old.symbol !== draft.symbol ||
  old.side !== draft.side || (old.entry_pct ?? null) !== (draft.entry_pct ?? null) ||
  old.stop_pct !== draft.stop_pct || old.take_pct !== draft.take_pct || old.horizon !== draft.horizon;

/** Allow floating-point round-off only; missing wire fields stay missing. */
export function tradeProbability(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= -1e-12 && value <= 1 + 1e-12 ?
    Math.min(1, Math.max(0, value)) : null;
}

/** Older direct model replays can carry the actual scenario object in plan.
 * The ordinary HTTP plan string means billing tier and is never an outcome. */
export function readTradeScenario(wire?: { scenario_outcome?: unknown; plan?: unknown }): TradePlanRow | undefined {
  const raw = wire?.scenario_outcome !== undefined ? wire.scenario_outcome : wire?.plan;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const row = raw as Record<string, unknown>;
  const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
  if (!finite(row.take) || row.take <= 0 || !finite(row.r_multiple) || row.r_multiple <= 0 ||
      ![row.p_take, row.p_stop, row.p_timeout].every((p) => p === null || tradeProbability(p) !== null) ||
      (row.expected_r !== null && !finite(row.expected_r))) return;
  return raw as TradePlanRow;
}

/** The model gives entry frequency out of all paths and weighted outcomes
 * conditional on entry. Only the entry count is recoverable as an integer. */
export function tradePlanEvidence(paths: unknown, pFill: unknown, row?: TradePlanRow) {
  const total = typeof paths === "number" && Number.isSafeInteger(paths) && paths > 0 ? paths : null;
  const fill = tradeProbability(pFill);
  const product = total !== null && fill !== null ? total * fill : null;
  const integer = product === null ? null : Math.round(product);
  const filled = product !== null && integer !== null && Math.abs(product - integer) <= 1e-8 ? integer : null;
  const take = fill === 0 ? null : tradeProbability(row?.p_take);
  const stop = fill === 0 ? null : tradeProbability(row?.p_stop);
  const timeout = fill === 0 ? null : tradeProbability(row?.p_timeout);
  const complete = fill !== null && fill > 0 && take !== null && stop !== null && timeout !== null &&
    Math.abs(take + stop + timeout - 1) <= 1e-8;
  return { total, filled, fill, take, stop, timeout,
    state: fill === 0 ? "no-entry" : complete ? "complete" : "incomplete" } as const;
}
export type TradePlanEvidence = ReturnType<typeof tradePlanEvidence>;
