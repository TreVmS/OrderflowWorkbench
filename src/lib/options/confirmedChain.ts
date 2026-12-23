import {decodeChain, type ChainRow} from "./analytics";
import type {OptionsChainSnapshot} from "./liveState";
import {inspectGammaInputs,type GammaEvidence} from "./gammaEvidence";
import {sameUnderlying} from "./quoteQuality";

export const GAMMA_REFRESH_MS = 30_000;
const reasons = {
  source: ["The response belongs to another asset or has invalid contracts.", "Источник вернул другую цепочку или некорректные контракты."],
  incomplete: ["Waiting for a complete chain from Feed.", "Feed ещё не передала полную цепочку."],
  time: ["Quote times are missing or outside the freshness window.", "Не все котировки имеют актуальные метки времени."],
  legacy: ["The legacy format cannot distinguish measured zeros from missing observations.", "Старый формат не позволяет отличить подтверждённые нули от отсутствующих наблюдений."],
  fields: ["Forward, IV, open interest or a required Greek is missing.", "В части контрактов нет форварда, IV, открытого интереса или нужных греков."],
  order: ["The response predates the displayed snapshot.", "Получен более старый снимок."],
};
export class IncompleteChain extends Error {
  constructor(readonly issue: keyof typeof reasons, readonly count = "", readonly evidence?:GammaEvidence) {super(reasons[issue][0] + count);}
  describe(ru:boolean) {return reasons[this.issue][ru ? 1 : 0] + this.count;}
}

/** Check both the requested asset and the identity encoded in the exchange symbol.
 * Deribit linear options encode the decimal separator as "d", e.g. TRX_USDC-...-0d275-P. */
export function matchesContract(row:ChainRow, asset:string) {
  const [pair, expiry, strike, side, ...rest] = row.sym.split("-");
  return !rest.length && (pair === asset || pair === asset + "_USDC") && expiry === row.exp &&
    /^\d+(?:[d.]\d+)?$/.test(strike) && Number(strike.replace("d",".")) === row.strike &&
    side === (row.kind === 1 ? "C" : "P");
}

export function activeContracts(snapshot:OptionsChainSnapshot, asset:string, now:number) {
  if (!sameUnderlying(snapshot?.underlying,asset) || !Array.isArray(snapshot.rows)) throw new IncompleteChain("source");
  const rows = decodeChain(snapshot.rows).filter(r => r.expTs > now);
  if (rows.some(r => !matchesContract(r,asset))) throw new IncompleteChain("source");
  return rows;
}

/** The total may include expired contracts, but it must be a real integer. A
 * JavaScript comparison alone accepts undefined, strings, fractions and NaN. */
export function completeOptionPopulation(snapshot:OptionsChainSnapshot, activeCount:number):boolean {
  const {expectedContracts:expected,initializedContracts:initialized,contractCount:total,stateVersion:version}=snapshot;
  return snapshot.stateStatus==='READY' && Number.isSafeInteger(version) && version>0 &&
    Number.isSafeInteger(expected) && expected>0 && initialized===expected && activeCount===expected &&
    Number.isSafeInteger(total) && total>=expected;
}

/** Admission happens before the cache write. Every visible metric then reads a single
 * immutable chain and calculation clock. Expired rows may still be in the raw book. */
export function confirmGamma(snapshot:OptionsChainSnapshot, asset:string, now:number, previous?:OptionsChainSnapshot) {
  const rows = activeContracts(snapshot, asset, now);
  const {expectedContracts: expected, stateVersion, lastUpdate} = snapshot;
  // Wrong/replayed epochs must never be shown as evidence for another snapshot or asset.
  const prior = previous && sameUnderlying(previous.underlying,asset) ? previous : undefined;
  if (prior && (prior.lastUpdate > lastUpdate || prior.stateVersion > stateVersion ||
      (prior.stateVersion === stateVersion && prior.lastUpdate !== lastUpdate))) throw new IncompleteChain("order");
  const evidence=inspectGammaInputs(rows,snapshot,now);
  if (!completeOptionPopulation(snapshot, rows.length))
    throw new IncompleteChain("incomplete", " " + rows.length + " / " + (expected || "—"),evidence);
  if (!evidence.ageVerified || evidence.fresh !== expected)
    throw new IncompleteChain("time", " " + evidence.fresh + " / " + expected,evidence);
  if (evidence.eligible !== expected)
    throw new IncompleteChain(evidence.legacyOnly ? "legacy" : "fields", " " + evidence.eligible + " / " + expected,evidence);
  if (prior?.stateVersion === stateVersion) return prior;
  return snapshot;
}
