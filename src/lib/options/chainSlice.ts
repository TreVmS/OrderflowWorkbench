import type {ChainRow} from "./analytics";
import {positive,strictSum} from "./observations";
import {quoteAge} from "./quoteQuality";

export type ContractSide = "both"|"call"|"put";
export const priceLabel = (n:number) => n>0 ? n.toLocaleString("en-US",{maximumFractionDigits:12}) : "—";
export function chainSlice(rows:readonly ChainRow[], expiry:string, side:ContractSide, now:number, threshold:number) {
  const byStrike = new Map<number,{strike:number;call:ChainRow[];put:ChainRow[]}>();
  const contracts = rows.filter(r=>r.exp===expiry && r.expTs>now);
  // Forward of this expiry only. A reference from another expiry is not a spot quote.
  const ref=contracts.filter(r=>positive(r.fwd)&&r.ts>0&&r.ts<=now)
    .sort((a,b)=>b.ts-a.ts||a.sym.localeCompare(b.sym,"en"))[0];
  const forward=ref?.fwd??null;
  const selected = contracts.filter(r=>side==="both" || (r.kind===1 ? side==="call" : side==="put"));
  for (const row of selected) {
    const column = byStrike.get(row.strike) ?? {strike:row.strike,call:[],put:[]};
    (row.kind===1 ? column.call : column.put).push(row);
    byStrike.set(row.strike,column);
  }
  const columns = [...byStrike.values()].sort((a,b)=>a.strike-b.strike).map(c=>({
    ...c, callOi:strictSum(c.call.map(r=>r.oi)), putOi:strictSum(c.put.map(r=>r.oi)),
  }));
  const atm = forward==null ? null : columns.reduce<number|null>((best,c)=>
    best===null || Math.abs(c.strike-forward)<Math.abs(best-forward) ? c.strike : best,null);
  const max = Math.max(0,...columns.flatMap(c=>[c.callOi??0,c.putOi??0]));
  const known = selected.filter(r=>r.oi!==null).length;
  const fresh = selected.filter(r=>quoteAge(r.ts,now,threshold)==="fresh").length;
  return {selected,columns,forward,forwardTime:ref?.ts??null,atm,max,known,fresh};
}

type CallPut={call:readonly ChainRow[];put:readonly ChainRow[]};
/** No one-sided or partial share of OI may be shown as a complete split. */
export function interestSplit(c:CallPut){
 const totals=(a:readonly ChainRow[])=>({total:strictSum(a.map(x=>x.oi)),listed:a.length,observed:a.filter(x=>x.oi!==null).length});
 const call=totals(c.call),put=totals(c.put);
 const sum=call.total!==null&&put.total!==null?call.total+put.total:null;
 const callShare=sum!==null&&Number.isFinite(sum)&&sum>0&&call.total!==null?100*call.total/sum:null;
 return {call,put,callShare};
}
