import {expect,it} from "vitest";
import {decodeChain,type WireChainRow} from "./analytics";
import {chainSlice,priceLabel,interestSplit} from "./chainSlice";
const now=Date.UTC(2026,11,21,2);
const option=(expiry:string,k:number,kind:1|-1,oi:number|null):WireChainRow=>[
 "TRX_USDC-"+expiry+"-"+String(k).replace(".","d")+"-"+(kind===1?"C":"P"),
 k,kind,45,null,null,null,null,null,null,oi,.278,null,now-1000,null,null,null,2];
const rows=decodeChain([option("25DEC26",.275,1,0),option("25DEC26",.275,-1,19),
  option("25DEC26",.28,1,null),option("25DEC26",.28,-1,2),option("25DEC27",.275,1,77)]);
it("retains the exact expiry, OI / base and fractional strike of each side",()=>{
 const s=chainSlice(rows,"25DEC26","both",now,60);
 expect(s).toMatchObject({max:19,atm:.28,forward:.278,known:3,fresh:4});
 expect(s.columns).toMatchObject([{strike:.275,callOi:0,putOi:19},{strike:.28,callOi:null,putOi:2}]);
 expect(s.columns[0].call[0].sym).toBe("TRX_USDC-25DEC26-0d275-C");
 expect(priceLabel(.275)).toBe("0.275");
});
it("keeps absent sides and stale observations distinct from a zero",()=>{
 const s=chainSlice(rows,"25DEC26","call",now+60_000,60);
 expect(s.columns[0].putOi).toBeNull();
 expect(s.fresh).toBe(0);
 expect(s.selected.map(r=>r.oi)).toEqual([0,null]);
 expect(chainSlice(rows,"25DEC27","put",now,60).columns).toEqual([]);
 expect(chainSlice(rows,"25DEC26","both",Date.UTC(2026,11,25,8),60).selected).toEqual([]);
});

it("only shows call/put shares when both full sides report nonzero total; a missing side is not zero",()=>{
 const both=chainSlice(rows,"25DEC26","both",now,60);
 expect(interestSplit(both.columns[0])).toMatchObject({call:{total:0,observed:1},put:{total:19,observed:1},callShare:0});
 expect(interestSplit(both.columns[1])).toMatchObject({call:{total:null,observed:0,listed:1},callShare:null});
 expect(interestSplit({call:[{...rows[0],oi:0}],put:[{...rows[1],oi:0}]}).callShare).toBeNull();
 expect(interestSplit({call:[],put:[rows[1]]}).callShare).toBeNull();
 const mismatch=chainSlice(rows.map(r=>({...r,ts:now+999})), "25DEC26","both",now,60);expect(mismatch.forward).toBeNull();
});
