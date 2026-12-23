import type {ChainRow} from "./analytics";
import {positive, nonnegative, strictSum, type Observation} from "./observations";
export type StrikeSide={oi:Observation;iv:Observation;delta:Observation;bidIv:Observation;askIv:Observation};
/** Across expiries show an OI-weighted IV only if all needed weights/positive-position IVs
 * were observed. A genuine OI of 0 receives weight 0, never an artificial epsilon. */
export function strikeSide(rows:readonly ChainRow[]):StrikeSide{
 const oi=strictSum(rows.map(r=>r.oi));
 if(rows.length===1){const r=rows[0];return {oi,iv:r.iv,delta:r.delta,bidIv:r.bidIv,askIv:r.askIv};}
 let volWeighted=0,valid=positive(oi);
 for(const r of rows){if(r.oi===0)continue;if(!positive(r.oi)||!nonnegative(r.iv)){valid=false;break;}volWeighted+=r.oi*r.iv;}
 return {oi,iv:valid&&positive(oi)?volWeighted/oi:null,delta:null,bidIv:null,askIv:null};
}
