import {describe,expect,it} from 'vitest';
import {decodeChain,type WireChainRow} from '@/lib/options/analytics';
import {buildListedIv,inspectIvSegment,type LocalIvCurve} from './listedIv';
import {optionSurfaceReceipt} from './snapshotReceipt';
const now=Date.UTC(2026,11,21,2),expiry='24DEC26';
const row=(k:number,iv:number|null):WireChainRow=>[`BTC-${expiry}-${k}-${k<100?'P':'C'}`,k,k<100?-1:1,iv,null,null,null,null,null,null,1,100,null,now-200,null,null,null,2];
const read=(leftWing:number)=>{
 const rows=decodeChain([row(70,leftWing),row(80,115),row(90,105),row(100,100),row(110,97)]);
 const s=buildListedIv(rows,now,60,.30,180,13)!;
 const c=s.strikes.indexOf(85), strike=s.strikes[c], v=s.iv[0][c]!, evidence=s.evidence[0][c];
 if(evidence.kind!=='interpolated')throw Error('Expected supported interior cell.');
 const {left,right}=evidence,coeff=inspectIvSegment(rows,now,60,strike,v,left,right)!;
 const mark=(a:typeof left)=>({symbol:a.sym,time:a.ts,strike:a.strike,iv:a.iv});
 const receipt=(co:LocalIvCurve|undefined, ru=false)=>optionSurfaceReceipt({asset:'BTC',family:'BTC',kind:'iv',snapshot:now,calculationTime:now,version:1,view:'map',retained:false,cell:{origin:'interpolated',value:v,strike,expiry,expiryTime:s.expiries[0].ts,selection:'pinned',marks:[mark(left),mark(right)],curve:co}},ru);
 return {v,coeff,rows,strike,left,right,receipt};
};
const parse=(text:string,pattern:RegExp)=>Number(pattern.exec(text)?.[1]);
// Independent polynomial/coefficients. Compute from round-tripped decimal text,
// not by passing an internal curve or querying the source again.
const replay=(text:string)=>{
 const t=parse(text,/^t = [^\n]*? = ([^\s]+)/m),h=parse(text,/^h = [^\n]*? = ([^\s]+)/m);
 const mL=parse(text,/mL = ([^;]+)/),mR=parse(text,/mR = ([^\s]+)/);
 const L=parse(text,/(?:Left|Слева): [^\n]*? · ([0-9.]+)% IV/),R=parse(text,/(?:Right|Справа): [^\n]*? · ([0-9.]+)% IV/);
 // Expanded with Horner: coefficients c2, c3 & slope terms differ from UI code.
 const c1=h*mL,c2=3*(R-L)-h*(2*mL+mR),c3=2*(L-R)+h*(mL+mR);
 return ((c3*t+c2)*t+c1)*t+L;
};
describe('audit an individual displayed IV, not a bulk market data export',()=>{
 it('identical adjacent OTM quotes and chosen strike can give two different valid IVs; the displayed receipts reproduce both',()=>{
  const a=read(118),b=read(400);
  expect([a.left.iv,a.right.iv,a.strike]).toEqual([b.left.iv,b.right.iv,b.strike]);
  expect(Math.abs(a.v-b.v)).toBeGreaterThan(.1);
  for(const s of [a,b])for(const ru of [false,true]){
   const txt=s.receipt(s.coeff,ru)!;expect(txt).toContain('mL = ');expect(txt).toContain('mR = ');
   expect(Math.abs(replay(txt)-s.v)).toBeLessThan(3e-13);
   expect(txt).not.toContain('BTC-24DEC26-70-P');
  }
 });
 it('does not attach a freely substituted slope, a wrong expected IV, a stale dataset or a different quote',()=>{
  const a=read(118);
  expect(a.receipt({...a.coeff,mL:a.coeff.mL+1})).toBeNull();
  expect(a.receipt({...a.coeff,t:0})).toBeNull();
  expect(inspectIvSegment(a.rows,now+60000,60,a.strike,a.v,a.left,a.right)).toBeNull();
  expect(inspectIvSegment(a.rows,now,60,a.strike,a.v+1,a.left,a.right)).toBeNull();
  expect(inspectIvSegment(a.rows,now,60,a.strike,a.v,{...a.left,ts:now-1},a.right)).toBeNull();
  expect(a.receipt(undefined)).toContain('two marks alone do not reproduce');
 });
});
