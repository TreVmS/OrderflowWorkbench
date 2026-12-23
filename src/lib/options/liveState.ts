import {optionWireRow,observedNumber as finiteNumber} from "./observations";
import type { WireChainRow } from "@/lib/options/analytics";

export type OptionStateStatus = "INITIALIZING" | "READY" | "DEGRADED" | "RESYNCING" | "STALE";
export type OptionsStreamStatus = "connecting" | "live" | "reconnecting" | "unavailable";
export type OptionsAvailability = "loading" | "unavailable" | "syncing" | "ready";

export type OptionsChainSnapshot = {
  underlying: string;
  updated: number;
  rows: WireChainRow[];
  stateStatus: OptionStateStatus;
  stateVersion: number;
  expectedContracts: number;
  initializedContracts: number;
  contractCount: number;
  lastUpdate: number;
  staleThresholdSeconds: number;
  source: string;
  /** Sparse only: a raw OI delta on these symbols needs an explicit base conversion. */
  nonBaseOi?:Readonly<Record<string,true>>;
};

/** HTTP seeds must not roll back a later SSE update or splice fields from two epochs.
 * In particular, keep the already admitted immutable book at an equal version.
 * Recovery from a legacy seed happens on the next explicit complete version. */
export function preferChainSeed(next:OptionsChainSnapshot,current?:OptionsChainSnapshot):OptionsChainSnapshot {
 if(current && next.underlying!==current.underlying)throw new Error("Cannot compare option chains for different assets.");
 const validVersion=Number.isSafeInteger(next.stateVersion) && next.stateVersion>0;
 if(next.stateStatus==="READY" && (!validVersion || !Number.isFinite(next.lastUpdate) || next.lastUpdate<=0)){
   if(current)return current;
   throw new Error("Feed returned a complete chain without a valid state version or timestamp.");
 }
 if(!current)return next;
 return !validVersion || next.stateVersion<=current.stateVersion || next.lastUpdate<current.lastUpdate ? current : next;
}

export type OptionStreamMessage = Record<string, unknown>;

/** Transport failures are not option-chain lifecycle events. */
export function optionsAvailability(
  snapshot: OptionsChainSnapshot | undefined,
  errorStatus: number | undefined,
  loading: boolean,
): OptionsAvailability {
  if (errorStatus === 401 || errorStatus === 403) return "unavailable";
  if (!snapshot) return loading ? "loading" : "unavailable";
  return optionsUsable(snapshot) ? "ready" : "syncing";
}

/** Share of the expected contracts that have a first quote; 0 when the upstream has not said how many to expect. */
export function optionsCoverage(snapshot: Pick<OptionsChainSnapshot, "expectedContracts" | "initializedContracts">): number {
  return snapshot.expectedContracts > 0 ? Math.min(1, snapshot.initializedContracts / snapshot.expectedContracts) : 0;
}

/** Below this share of contracts the chain is too thin for analytics; at or above it a re-sync is shown as a small badge, not a blocking panel. */
export const USABLE_COVERAGE = 0.9;

/**
 * A chain is usable when it is complete, or when the upstream is still re-syncing / degraded but at least
 * 90% of the contracts have quotes and rows for them are present. Analytics over such a chain only miss the
 * few contracts that have not quoted yet.
 */
export function optionsUsable(snapshot: OptionsChainSnapshot): boolean {
  if (!(snapshot.expectedContracts > 0)) return false;
  const need = Math.ceil(snapshot.expectedContracts * USABLE_COVERAGE);
  if (snapshot.stateStatus === "READY") {
    return snapshot.initializedContracts >= snapshot.expectedContracts
      && snapshot.contractCount >= snapshot.expectedContracts
      && snapshot.rows.length >= snapshot.expectedContracts;
  }
  if (snapshot.stateStatus !== "RESYNCING" && snapshot.stateStatus !== "DEGRADED") return false;
  return snapshot.initializedContracts >= need && snapshot.rows.length >= need;
}

export type ApplyOptionMessageResult =
  | { kind: "applied"; snapshot: OptionsChainSnapshot }
  | { kind: "ignored" }
  | { kind: "resync" };

const STATUSES = new Set<OptionStateStatus>(["INITIALIZING", "READY", "DEGRADED", "RESYNCING", "STALE"]);

function statusOf(value: unknown, fallback: OptionStateStatus): OptionStateStatus {
  return typeof value === "string" && STATUSES.has(value as OptionStateStatus)
    ? value as OptionStateStatus
    : fallback;
}

function fieldValue(changes: Record<string, unknown>, keys: string[], fallback: number): number {
  for (const key of keys) {
    if (changes[key] == null) continue;
    const parsed = finiteNumber(changes[key]);
    if (parsed != null) return parsed;
  }
  return fallback;
}

function optionKind(changes: Record<string, unknown>, symbol: string, fallback?: 1 | -1): 1 | -1 | null {
  const optionType = String(changes.option_type ?? "").toLowerCase();
  if (optionType === "call") return 1;
  if (optionType === "put") return -1;
  const suffix = /-([CP])$/i.exec(symbol)?.[1]?.toUpperCase();
  if (suffix === "C") return 1;
  if (suffix === "P") return -1;
  return fallback ?? null;
}

function retainedUnits(units:OptionsChainSnapshot["nonBaseOi"],symbol:string,patch:Record<string,unknown>|null){
  if(patch && !Object.hasOwn(patch,"open_interest_unit"))return units;
  const nonBase=!!patch && patch.open_interest_unit!=="base", prev=!!units && Object.hasOwn(units,symbol);
  if(prev===nonBase)return units;
  const next={...units};if(nonBase)next[symbol]=true;else delete next[symbol];
  return Object.keys(next).length?next:undefined;
}

function mergeWireRow(previous: WireChainRow | undefined, symbol: string, changes: Record<string, unknown>, nonBaseUnit:boolean): WireChainRow | null {
  const kind = optionKind(changes, symbol, previous?.[2]);
  const parsedStrike = finiteNumber(changes.strike);
  const strike = parsedStrike != null ? parsedStrike : previous?.[1] ?? 0;
  if (!kind || !(strike > 0)) return null;
  return optionWireRow(changes,symbol,kind,strike,previous,nonBaseUnit);
}

/** Applies one ordered Feed lifecycle or contract event to a complete snapshot. */
export function applyOptionStreamMessage(
  snapshot: OptionsChainSnapshot,
  message: OptionStreamMessage,
): ApplyOptionMessageResult {
  const channel = String(message.channel ?? "");
  const underlying = String(message.underlying ?? "").toUpperCase();
  if (underlying && underlying !== snapshot.underlying.toUpperCase()) return { kind: "ignored" };
  if (message.type === "stream_discontinuity") return { kind: "resync" };
  if (channel !== "options.chain" && channel !== "options.state") return { kind: "ignored" };

  const version = finiteNumber(message.state_version);
  if (version == null || !Number.isSafeInteger(version) || version < 0) return { kind: "resync" };
  if (version <= snapshot.stateVersion) return { kind: "ignored" };
  if (version !== snapshot.stateVersion + 1) return { kind: "resync" };

  const expectedContracts = finiteNumber(message.expected_contracts);
  const initializedContracts = finiteNumber(message.initialized_contracts);
  const source = typeof message.source === "string" ? message.source : snapshot.source;
  const nextBase: OptionsChainSnapshot = {
    ...snapshot,
    stateStatus: statusOf(message.state_status, snapshot.stateStatus),
    stateVersion: version,
    expectedContracts: expectedContracts ?? snapshot.expectedContracts,
    initializedContracts: initializedContracts ?? snapshot.initializedContracts,
    source,
  };

  if (channel === "options.state") return { kind: "applied", snapshot: nextBase };

  const symbol = String(message.symbol ?? "");
  if (!symbol) return { kind: "resync" };
  if (message.type === "delete" || (message.changes as Record<string, unknown> | undefined)?._deleted === true) {
    const rows = snapshot.rows.filter((row) => row[0] !== symbol);
    return {
      kind: "applied",
      snapshot: { ...nextBase, rows, contractCount: rows.length, nonBaseOi:retainedUnits(snapshot.nonBaseOi,symbol,null) },
    };
  }
  if (message.type !== "update") return { kind: "resync" };
  const changes = message.changes;
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return { kind: "resync" };
  const patch = changes as Record<string, unknown>;
  const index = snapshot.rows.findIndex((row) => row[0] === symbol);
  const previous = index >= 0 ? snapshot.rows[index] : undefined;
  const row = mergeWireRow(previous, symbol, patch,!!snapshot.nonBaseOi && Object.hasOwn(snapshot.nonBaseOi,symbol));
  if (!row) return { kind: "resync" };
  const rows = [...snapshot.rows];
  if (index >= 0) rows[index] = row;
  else rows.push(row);
  const received = fieldValue(message, ["received_timestamp", "exchange_timestamp"], snapshot.lastUpdate);
  return {
    kind: "applied",
    snapshot: {
      ...nextBase,
      nonBaseOi:retainedUnits(snapshot.nonBaseOi,symbol,patch),
      rows,
      contractCount: rows.length,
      updated: Math.max(snapshot.updated, received),
      lastUpdate: Math.max(snapshot.lastUpdate, received),
    },
  };
}

/** Apply a transport batch with one row copy and one symbol index. */
export function applyOptionStreamBatch(
  snapshot: OptionsChainSnapshot,
  messages: OptionStreamMessage[],
): ApplyOptionMessageResult {
  let next = snapshot;
  let rows = snapshot.rows;
  let indexBySymbol: Map<string, number> | undefined;
  let applied = false;

  const writableRows = () => {
    if (!indexBySymbol) {
      rows = [...rows];
      indexBySymbol = new Map(rows.map((row, index) => [row[0], index]));
    }
  };

  for (const message of messages) {
    const channel = String(message.channel ?? "");
    const underlying = String(message.underlying ?? "").toUpperCase();
    if (underlying && underlying !== snapshot.underlying.toUpperCase()) continue;
    if (message.type === "stream_discontinuity") return { kind: "resync" };
    if (channel !== "options.chain" && channel !== "options.state") continue;

    const version = finiteNumber(message.state_version);
    if (version == null || !Number.isSafeInteger(version) || version < 0) return { kind: "resync" };
    if (version <= next.stateVersion) continue;
    if (version !== next.stateVersion + 1) return { kind: "resync" };

    const expectedContracts = finiteNumber(message.expected_contracts);
    const initializedContracts = finiteNumber(message.initialized_contracts);
    next = {
      ...next,
      stateStatus: statusOf(message.state_status, next.stateStatus),
      stateVersion: version,
      expectedContracts: expectedContracts ?? next.expectedContracts,
      initializedContracts: initializedContracts ?? next.initializedContracts,
      source: typeof message.source === "string" ? message.source : next.source,
    };
    applied = true;
    if (channel === "options.state") continue;

    const symbol = String(message.symbol ?? "");
    if (!symbol) return { kind: "resync" };
    writableRows();
    const index = indexBySymbol!.get(symbol);
    if (message.type === "delete" || (message.changes as Record<string, unknown> | undefined)?._deleted === true) {
      if (index !== undefined) {
        rows.splice(index, 1);
        indexBySymbol!.delete(symbol);
        for (let i = index; i < rows.length; i++) indexBySymbol!.set(rows[i][0], i);
      }
      next = { ...next, contractCount: rows.length, nonBaseOi:retainedUnits(next.nonBaseOi,symbol,null) };
      continue;
    }
    if (message.type !== "update") return { kind: "resync" };
    const changes = message.changes;
    if (!changes || typeof changes !== "object" || Array.isArray(changes)) return { kind: "resync" };
    const patch=changes as Record<string,unknown>;
    const row = mergeWireRow(index === undefined ? undefined : rows[index], symbol, patch,!!next.nonBaseOi && Object.hasOwn(next.nonBaseOi,symbol));
    if (!row) return { kind: "resync" };
    if (index === undefined) {
      indexBySymbol!.set(symbol, rows.length);
      rows.push(row);
    } else rows[index] = row;
    const received = fieldValue(message, ["received_timestamp", "exchange_timestamp"], next.lastUpdate);
    next = {
      ...next,
      nonBaseOi:retainedUnits(next.nonBaseOi,symbol,patch),
      contractCount: rows.length,
      updated: Math.max(next.updated, received),
      lastUpdate: Math.max(next.lastUpdate, received),
    };
  }

  return applied ? { kind: "applied", snapshot: { ...next, rows } } : { kind: "ignored" };
}
