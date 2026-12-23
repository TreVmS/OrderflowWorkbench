import type { FundingCarryVenue } from "./types";

const HOUR_MS = 3_600_000;
export const FUNDING_TAPE_WINDOW_MS = 24 * HOUR_MS;
const MAX_PROJECTED_MARKS = 24;
const MIN_MARK_INTERVAL_MS = 60_000;
const FIRST_VALID_TIMESTAMP = Date.UTC(2009, 0, 1);
const MAX_DATE_MS = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

export function fundingNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? (value === 0 ? 0 : value) : null;
}

function fundingTime(value: unknown): number | null {
  const ms = fundingNumber(value);
  return ms !== null && Number.isSafeInteger(ms) && ms >= FIRST_VALID_TIMESTAMP && ms <= MAX_DATE_MS ? ms : null;
}

export type FundingScheduleState = "not-reported" | "passed" | "in-window" | "after-window";
export type FundingTapeRow = ReturnType<typeof fundingTapeRow>;

/** Present exactly the time in the feed, then distinctly conditional repeats.
 * A previously reported time cannot establish any subsequent venue schedule. */
export function fundingTapeRow(venue: FundingCarryVenue, viewTime: number) {
  const end = viewTime + FUNDING_TAPE_WINDOW_MS;
  const reportedAt = fundingTime(venue.next_funding_time);
  const state: FundingScheduleState = reportedAt === null ? "not-reported" : reportedAt <= viewTime ? "passed" :
    reportedAt > end ? "after-window" : "in-window";
  const modelPerSettlement = venue.available ? fundingNumber(venue.position_carry_next_settlement) : null;
  const modelPerDay = venue.available ? fundingNumber(venue.position_carry_per_day) : null;
  const intervalHours = fundingNumber(venue.interval_hours);
  const step = intervalHours === null ? 0 : Math.round(intervalHours * HOUR_MS);
  const possibleRepeats = state === "in-window" && reportedAt !== null && modelPerSettlement !== null &&
    Number.isSafeInteger(step) && step >= MIN_MARK_INTERVAL_MS ? Math.floor((end - reportedAt) / step) : 0;
  const projected = reportedAt === null ? [] : Array.from({ length: Math.min(possibleRepeats, MAX_PROJECTED_MARKS) },
    (_, i) => reportedAt + (i + 1) * step);
  return {
    venue: venue.venue,
    state,
    reportedAt,
    lastSettledAt: venue.available ? fundingTime(venue.last_settled_at) : null,
    modelPerSettlement,
    modelPerDay,
    intervalHours: step >= MIN_MARK_INTERVAL_MS && Number.isSafeInteger(step) ? intervalHours : null,
    projected,
    possibleRepeats,
  };
}

export function nextReportedFunding(rows: readonly FundingTapeRow[]) {
  return rows.reduce<FundingTapeRow | null>((earliest, row) => {
    if (row.reportedAt === null || (row.state !== "in-window" && row.state !== "after-window")) return earliest;
    return earliest?.reportedAt != null && earliest.reportedAt <= row.reportedAt ? earliest : row;
  }, null);
}

export function fundingUTC(ms: number, short = false) {
  const iso = new Date(ms).toISOString();
  return short ? iso.slice(11, 16) : `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

export function fundingInputAge(ms: number, viewTime: number, ru = false) {
  if (ms > viewTime) return ru ? "время позже часов устройства" : "ahead of device clock";
  const mins = Math.floor((viewTime - ms) / 60_000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (days) return ru ? `${days} д ${hours % 24} ч назад` : `${days}d ${hours % 24}h ago`;
  if (hours) return ru ? `${hours} ч ${mins % 60} мин назад` : `${hours}h ${mins % 60}m ago`;
  return ru ? `${mins} мин назад` : `${mins}m ago`;
}

const dollars = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const smallDollars = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
export function fundingUSD(value: number | null | undefined, showSign = true) {
  const amount = fundingNumber(value);
  if (amount === null) return "—";
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "−" : showSign && amount > 0 ? "+" : "";
  const figure = abs > 0 && abs < 0.000001 ? "<0.000001" : (abs > 0 && abs < 0.01 ? smallDollars : dollars).format(abs);
  return `${sign}${figure} USD`;
}
