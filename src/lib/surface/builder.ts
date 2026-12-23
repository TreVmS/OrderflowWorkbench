import {evaluate} from '@/lib/chart/studies/expression';
import type {Expression,SurfaceConfig} from '@/lib/terminal/account';
import type {ChainRow} from '@/lib/options/analytics';
import {quoteAge} from '@/lib/options/quoteQuality';
import type {Bar} from '@/lib/api/types';
import type {TapeTrade} from '@/lib/orderflow/footprint';
export const sources={candles:{axes:['hour','day'],inputs:['open','high','low','close','volume'],sides:['both']},options:{axes:['strike','expiry'],inputs:['iv','oi','gamma','delta','strike'],sides:['both','call','put']},prints:{axes:['price','minute'],inputs:['price','qty','usd'],sides:['both','buy','sell']}} as const;
export const venues=['bybit','binance','okx','bitget','gate','coinbase','hyperliquid','kraken'] as const;
export const STEP=300000;
export type Point={ts:number;xy:Record<string,number>;v:Record<string,number|null>;observed:boolean;id:string};
export type Reading={x:string;y:string;z:number|null;ts:number;inputs:Record<string,number|null>;id:string};
export type Built={x:string[];y:string[];z:(number|null)[][];n:number[][];sample:Reading[];sourceRows:number;slots:number;usable:number;knownCells:number;minTime:number|null;maxTime:number|null};
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
export function defaults(source:SurfaceConfig['source'],symbol='BTCUSDT',exchange='bybit'):SurfaceConfig {
 const chosen=source==='options'?symbol.replace(/(?:USDT|USDC|USD)$/,''):(/(?:USDT|USDC|USD)$/.test(symbol)?symbol:symbol+'USDT');
 return {id:'custom',name:source==='candles'?'Realized volatility':source==='prints'?'Observed size':'Listed IV',description:'',source,
   symbol:/^[A-Z0-9]{2,30}$/.test(chosen)?chosen:source==='options'?'BTC':'BTCUSDT',exchange:source==='options'?'deribit':(venues as readonly string[]).includes(exchange)?exchange:'bybit',
   x:sources[source].axes[0],y:sources[source].axes[1],side:source==='options'?'call':'both',aggregation:'mean',
   limit:source==='options'?2048:576,bucket:10,minimum:null,maximum:null,
   formula:source==='candles'?'100 * rv(close, n)':source==='prints'?'qty':'iv',inputs:[source==='candles'?'close':source==='prints'?'qty':'iv'],
   parameters:source==='candles'?{n:12}:{},unit:source==='candles'||source==='options'?'%':'base'};
}
export function validConfig(q:unknown):q is SurfaceConfig{
 if(!q||typeof q!=='object'||Array.isArray(q))return false;
 const a=q as SurfaceConfig;
 if(!['symbol','id','name','description','source','exchange','x','y','side','aggregation','formula','unit'].every(k=>typeof a[k as keyof SurfaceConfig]==='string')||
  !Array.isArray(a.inputs)||!a.parameters||typeof a.parameters!=='object'||Array.isArray(a.parameters)||
  Object.keys(a.parameters).length>8||Object.entries(a.parameters).some(([k,v])=>!/^[a-z][a-z0-9_]{0,20}$/.test(k)||!finite(v)||Math.abs(v)>1e6)||a.description.length>600)return false;
 return validShape(a);
}
function validShape(q:SurfaceConfig):boolean{
 const s=Object.hasOwn(sources,q.source)?sources[q.source]:null;if(!s)return false;
 return /^[A-Z0-9]{2,30}$/.test(q.symbol)&&/^[a-zA-Z0-9_-]{1,70}$/.test(q.id)&&q.name.trim().length>0&&q.name.length<=80&&
  (q.source==='options'||/(?:USDT|USDC|USD)$/.test(q.symbol))&&
  (s.axes as readonly string[]).includes(q.x)&&(s.axes as readonly string[]).includes(q.y)&&q.x!==q.y&&
  (s.sides as readonly string[]).includes(q.side)&&(q.source==='options'?q.exchange==='deribit':(venues as readonly string[]).includes(q.exchange))&&
  q.inputs.length>0&&q.inputs.length<=8&&q.inputs.every(i=>(s.inputs as readonly string[]).includes(i))&&new Set(q.inputs).size===q.inputs.length&&
  ['mean','sum','min','max','last'].includes(q.aggregation)&&Number.isSafeInteger(q.limit)&&q.limit>=2&&q.limit<=2048&&
  finite(q.bucket)&&q.bucket>=1e-8&&q.bucket<=1e6&&q.formula.length>0&&q.formula.length<=320&&q.unit.length<=20&&
  (q.minimum===null||finite(q.minimum))&&(q.maximum===null||finite(q.maximum))&&(q.minimum===null||q.maximum===null||q.minimum<=q.maximum);
}
/** An explicitly missing five-minute input breaks every rolling calculation. Conflicting duplicate times are not resolved by arrival order. */
export function candlesToPoints(rows:readonly Pick<Bar,'ts_open'|'open'|'high'|'low'|'close'|'volume'|'coverage'>[],start:number,n:number):Point[]{
 if(!Number.isSafeInteger(n)||n<2||n>2048||!Number.isSafeInteger(start)||start<0||start%STEP)throw Error('Invalid closed candle window');
 const index=new Map<number,typeof rows[number]|null>();for(const a of rows){const t=Date.parse(a.ts_open);if(!Number.isFinite(t)||t<start||t>=start+n*STEP||t%STEP)continue;
  if(!index.has(t)){index.set(t,a);continue;}const old=index.get(t);if(!old||sources.candles.inputs.some(k=>old[k]!==a[k])||old.coverage?.state!==a.coverage?.state)index.set(t,null);}
 return Array.from({length:n},(_,i)=>{const t=start+i*STEP,row=index.get(t),ok=row!=null&&!['forming','partial','invalid'].includes(row.coverage?.state??'');return {ts:t,xy:{hour:new Date(t).getUTCHours(),day:Math.floor(t/86400000)*86400000},id:new Date(t).toISOString(),observed:ok&&finite(row.close),v:Object.fromEntries(sources.candles.inputs.map(k=>[k,ok&&finite(row![k])?row![k]:null]))};});
}
export function optionsToPoints(rows:readonly ChainRow[],q:SurfaceConfig,at:number,ttl:number):Point[]{
 const active=rows.filter(r=>r.expTs>at);const families=new Set(active.map(r=>r.sym.split('-',1)[0]));
 // Inverse and USDC series can share axes but differ in contract and OI units. Never average them together.
 const family=families.has(q.symbol)?q.symbol:families.size===1?[...families][0]:null;
 return active.filter(r=>r.sym.split('-',1)[0]===family&&(q.side==='both'||r.kind===(q.side==='call'?1:-1))).sort((a,b)=>a.expTs-b.expTs||a.strike-b.strike||a.sym.localeCompare(b.sym,'en')).slice(0,q.limit).map(r=>{
  const fresh=ttl>0&&quoteAge(r.ts,at,ttl)==='fresh';return {id:r.sym,ts:r.ts,xy:{strike:r.strike,expiry:r.expTs},observed:fresh,
   v:Object.fromEntries(sources.options.inputs.map(k=>[k,fresh&&finite(r[k])?r[k]:null]))};});
}
export function printsToPoints(items:readonly TapeTrade[],venueIndex:number,q:SurfaceConfig,now:number):Point[]{
 if(venueIndex<0)return [];return items.filter(p=>p.venue===venueIndex&&(p.side===1||p.side===-1)&&(q.side==='both'||p.side===(q.side==='buy'?1:-1))&&
  finite(p.price)&&p.price>0&&finite(p.qty)&&p.qty>0&&finite(p.ts)&&p.ts>now-60000&&p.ts<=now).sort((a,b)=>a.ts-b.ts||a.id-b.id).slice(-q.limit).map(p=>({id:String(p.id),ts:p.ts,observed:true,
    xy:{minute:Math.floor(p.ts/60000)*60000,price:Number((Math.floor(p.price/q.bucket)*q.bucket).toPrecision(13))},v:{price:p.price,qty:p.qty,usd:p.price*p.qty}}));
}
const text=(axis:string,v:number)=>axis==='day'?new Date(v).toISOString().slice(0,10):axis==='expiry'?new Date(v).toISOString().slice(0,16)+'Z':axis==='minute'?new Date(v).toISOString().slice(0,16)+'Z':axis==='hour'?String(v).padStart(2,'0')+':00':String(v);
/** Computes a validated expression on the device. Only fixed input arrays reach the interpreter. */
export function buildCustom(q:SurfaceConfig,tree:Expression,rows:readonly Point[],bounds:{cells:number;ms:number},clock=()=>performance.now()):Built{
 const start=clock();if(!validConfig(q)||rows.length>q.limit||!Number.isSafeInteger(bounds.cells)||bounds.cells<1||bounds.cells>8192||!finite(bounds.ms)||bounds.ms<=0||bounds.ms>1500)throw Error('Invalid surface limits');
 const xs=[...new Set(rows.map(r=>r.xy[q.x]))].sort((a,b)=>a-b),ys=[...new Set(rows.map(r=>r.xy[q.y]))].sort((a,b)=>a-b);
 if([...xs,...ys].some(x=>!finite(x)))throw Error('Missing axis coordinate');
 if(xs.length*ys.length>bounds.cells)throw Error('Grid too large. Reduce the limit or increase the price bucket.');
 const ix=new Map(xs.map((k,c)=>[k,c])),iy=new Map(ys.map((k,r)=>[k,r]));
 const x=xs.map(k=>text(q.x,k)),y=ys.map(k=>text(q.y,k)),z=ys.map(()=>xs.map(()=>null as number|null)),n=ys.map(()=>xs.map(()=>0));
 const result:Built={x,y,z,n,sample:[],sourceRows:rows.filter(r=>r.observed).length,slots:rows.length,usable:0,knownCells:0,minTime:null,maxTime:null};
 if(!rows.length)return result;
 const columns=Object.fromEntries(q.inputs.map(k=>[k,Float64Array.from(rows,r=>r.observed&&finite(r.v[k])?r.v[k]!:NaN)]));
 const vals=evaluate(tree,columns,q.parameters,q.source==='candles');
 type Acc={total:number;min:number;max:number;last:number;ts:number;tie:boolean};const groups=new Map<number,Acc>();
 rows.forEach((r,i)=>{if((i&63)===0&&clock()-start>bounds.ms)throw Error('Calculation deadline exceeded. Reduce the selection.');const a=iy.get(r.xy[q.y])!,b=ix.get(r.xy[q.x])!,v=vals[i],ok=r.observed&&finite(v)&&(q.minimum===null||v>=q.minimum)&&(q.maximum===null||v<=q.maximum);
   if(result.sample.length<10&&r.observed)result.sample.push({x:x[b],y:y[a],z:ok?v:null,ts:r.ts,inputs:Object.fromEntries(q.inputs.map(k=>[k,r.v[k]??null])),id:r.id});if(!ok)return;
   result.minTime=result.minTime===null?r.ts:Math.min(result.minTime,r.ts);result.maxTime=result.maxTime===null?r.ts:Math.max(result.maxTime,r.ts);
   const k=a*xs.length+b;let g=groups.get(k);if(!g){g={total:0,min:v,max:v,last:v,ts:r.ts,tie:false};groups.set(k,g);}n[a][b]++;result.usable++;g.total+=v;g.min=Math.min(g.min,v);g.max=Math.max(g.max,v);
   if(r.ts>g.ts){g.last=v;g.ts=r.ts;g.tie=false;}else if(r.ts===g.ts&&g.last!==v)g.tie=true;
 });
 for(const [k,g] of groups){const a=Math.floor(k/xs.length),b=k%xs.length;const v=q.aggregation==='mean'?g.total/n[a][b]:q.aggregation==='sum'?g.total:q.aggregation==='min'?g.min:q.aggregation==='max'?g.max:g.tie?null:g.last;
  if(finite(v)){z[a][b]=v;result.knownCells++;}}
 if(clock()-start>bounds.ms)throw Error('Calculation deadline exceeded. Reduce the selection.');return result;
}
