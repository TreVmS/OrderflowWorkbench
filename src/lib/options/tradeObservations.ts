/** Local Options Tape adapter. A missing measurement does not erase the other
 * observations on a real print, and a missing aggressor is never a buy. */
import { nonnegative, observedNumber, positive, type Observation } from "./observations";
import type { WireTrade } from "./analytics";

const numberOrNull = (v: unknown, accept: (x: unknown) => boolean): Observation => {
  const n = observedNumber(v);
  return n !== null && accept(n) ? n : null;
};
const stringValue = (v: unknown) => typeof v === "string" ? v.trim() : "";

export function optionTradeWire(raw: Record<string, unknown>, underlying: string): WireTrade | null {
  const sym = stringValue(raw.symbol).toUpperCase();
  const [instrument] = sym.split("-");
  const [base, settlement] = instrument.split("_");
  const kindText = stringValue(raw.option_type).toLowerCase();
  const kind = kindText === "call" ? 1 : kindText === "put" ? -1 : null;
  const strike = numberOrNull(raw.strike, positive);
  const execution = numberOrNull(raw.exchange_timestamp, positive);
  const ts = execution ?? numberOrNull(raw.received_timestamp, positive);
  const size = numberOrNull(raw.size, positive);
  if (!kind || base !== underlying.toUpperCase() || ts === null || strike === null || size === null) return null;
  const tag = raw.trade_id;
  const seq = observedNumber(raw.trade_seq);
  const id = typeof tag === "string" ? tag.trim() : typeof tag === "number" && Number.isSafeInteger(tag) && tag >= 0 ? String(tag) : "";
  const stableId = id || (seq !== null && Number.isSafeInteger(seq) && seq >= 0 ? `${sym}:seq:${seq}` : "");
  if (!stableId) return null; // timestamp, quantity and premium cannot uniquely identify a fill

  const sideText = stringValue(raw.aggressor_side).toLowerCase();
  const side = sideText === "buy" ? 1 : sideText === "sell" ? -1 : null;
  const index = numberOrNull(raw.index_price, positive);
  const quoted = numberOrNull(raw.price, nonnegative);
  const currency = stringValue(raw.quote_currency).toUpperCase() || settlement || base;
  // Same USD-equivalent convention as the chain for USDC. A USD-quoted
  // execution already gives its unit dollar price; a coin quote needs its own
  // execution-time index, not today's mark (except an observed zero premium).
  const isUsd = currency === "USD" || currency === "USDC";
  const basePrice = quoted === null ? null : currency === base ? quoted : isUsd && index !== null ? quoted / index : null;
  const unitUsd = quoted === null ? null : isUsd ? quoted : currency === base && (index !== null || quoted === 0)
    ? quoted * (index ?? 0) : null;
  return [stableId, ts, sym, strike, kind, side, size, nonnegative(basePrice) ? basePrice : null,
    numberOrNull(raw.iv, nonnegative), index, raw.block_trade_id ? 1 : 0, 2, nonnegative(unitUsd) ? unitUsd : null, execution === null ? 0 : 1];
}
