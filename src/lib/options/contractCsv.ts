import type {ChainRow} from "./analytics";
import {finite} from "./observations";
import {quoteTimeUtc} from "./quoteQuality";
export const OPTION_CSV_COLUMNS=["contract","expiry","strike","type","mark_premium_base_equivalent","bid_premium_base_equivalent","ask_premium_base_equivalent","volume_native","forward_usd","mark_iv_pct","bid_iv_pct","ask_iv_pct","delta","gamma","vega","theta","oi_base_quantity","timestamp","observation_format"];
export function contractCsv(rows:readonly ChainRow[]):string{
 const values=rows.map(r=>[r.sym,r.exp,r.strike,r.kind===1?"call":"put",r.mark,r.bid,r.ask,r.volume,r.fwd,r.iv,r.bidIv,r.askIv,r.delta,r.gamma,r.vega,r.theta,r.oi,quoteTimeUtc(r.ts),r.legacyProvenance?"legacy_or_legacy_patch":"explicit"]);
 const cell=(v:unknown)=>'"'+(typeof v==="string"?(/^[\s]*[=+@-]/.test(v)?"'"+v:v):finite(v)?String(v):"").replaceAll('"','""')+'"';
 return [OPTION_CSV_COLUMNS,...values].map(row=>row.map(cell).join(",")).join("\n");
}
