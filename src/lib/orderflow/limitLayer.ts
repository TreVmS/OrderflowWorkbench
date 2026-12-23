import {DOM_BOOK_MAX_AGE_MS,DOM_BOOK_FUTURE_SKEW_MS} from "./dom";
import type {WireBook,WireLevel} from "./wire";

type Observation={at:number;median:number};
export type LimitRow={side:"bid"|"ask";price:number;amount:number;quote:number;multiple:number|null};
export type LiveDepth={
  at:number;counts:[number,number];levels:LimitRow[];received:boolean;
  ready:[boolean,boolean];status:"current"|"waiting"|"stale"|"learning"|"partial";
};
const empty=(status:LiveDepth["status"]="waiting"):LiveDepth=>({at:0,counts:[0,0],ready:[false,false],received:false,levels:[],status});
function median(a:number[]){a.sort((x,y)=>x-y);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:NaN;}
function record(history:Observation[],side:WireLevel[],at:number){
 // Compare the observed book against recent snapshots of the same side.
 // A repeated frame is never treated as a second sample.
 while(history.length&&at-history[0].at>45_000)history.shift();
 if(side.length<8){history.length=0;return NaN;}
 if(!history.length||at-history[history.length-1].at>=850){
   history.push({at,median:median(side.map(([p,q])=>p*q))});
 }
 if(history.length<4||at-history[0].at<3000)return NaN;
 return median(history.map(s=>s.median));
}
export class LimitBaseline{
 private id="";
 private last=0;
 private bid:Observation[]=[];
 private ask:Observation[]=[];
 private previous?:WireBook;
 private result=empty();
 clear(status:LiveDepth["status"]="waiting"){
   this.last=0;this.bid=[];this.ask=[];this.previous=undefined;
   return this.result=empty(status);
 }
 accept(instrument:string,book:WireBook|undefined,now:number):LiveDepth{
   if(!book||book.observedIssue||book.depth&&book.depth.scope!=="received")return this.clear();
   if(now-book.ts>DOM_BOOK_MAX_AGE_MS||book.ts-now>DOM_BOOK_FUTURE_SKEW_MS)return this.clear("stale");
   const id=[instrument,book.venue,book.epoch].join("/");
   if(id!==this.id||book.ts<this.last||book.ts-this.last>DOM_BOOK_MAX_AGE_MS)this.clear();
   if(this.previous===book)return this.result;
   this.previous=book;this.id=id;this.last=book.ts;
   const levels:LimitRow[]=[];
   const append=(side:"bid"|"ask",values:WireLevel[],base:number)=>{
     const ready=base>0&&Number.isFinite(base);
     for(const [price,amount] of values){
       const quote=price*amount;
       if(price>0&&amount>0&&Number.isFinite(quote))levels.push({side,price,amount,quote,multiple:ready?quote/base:null});
     }
     return ready;
   };
   const bids=append("bid",book.bids,record(this.bid,book.bids,book.ts));
   const asks=append("ask",book.asks,record(this.ask,book.asks,book.ts));
   levels.sort((a,b)=>(b.multiple??0)-(a.multiple??0)||b.quote-a.quote);
   return this.result={at:book.ts,levels,counts:[book.bids.length,book.asks.length],received:!!book.depth,
     ready:[bids,asks],status:bids&&asks?"current":bids||asks?"partial":"learning"};
 }
}
export function density(step:number,bars:number,sensitivity:number){
 const scale=step>=86400000?3:step>=14400000?1.8:step>=3600000?1.35:1;
 const zoom=Math.max(1,Math.min(3,Math.sqrt(Math.max(1,bars)/140)));
 const factor=scale*zoom;
 const threshold=Math.round(100*factor*4*2**((50-Math.max(1,Math.min(100,sensitivity)))/24))/100;
 return {threshold};
}
/** Every received in-view price has a guide, including during median warm-up.
 * Sensitivity controls emphasis/text, never price, displayed depth, or viewport. */
export function limitRows(depth:LiveDepth,now:number,y:(price:number)=>number,top:number,h:number,filter:ReturnType<typeof density>){
 const out:{row:LimitRow;py:number;prominent:boolean}[]=[];
 if(!depth.at||now-depth.at>DOM_BOOK_MAX_AGE_MS||depth.at-now>DOM_BOOK_FUTURE_SKEW_MS)return out;
 for(const row of depth.levels){
   const py=y(row.price);if(!Number.isFinite(py)||py<top||py>top+h)continue;
   out.push({row,py,prominent:row.multiple!==null&&row.multiple>=filter.threshold});
 }
 return out;
}
type ScreenLevel=ReturnType<typeof limitRows>[number];
/** Pick readable labels without dropping the actual price guides. Levels
 * are ranked by the same-side baseline; under a pointer show that exact row first. */
export function limitLabels(rows:ScreenLevel[],top:number,bottom:number,pointer:number|null){
 const chosen:ScreenLevel[]=[];
 const bins=new Set<number>(),slot=(y:number)=>Math.floor((y-top)/13);
 function add(r:ScreenLevel){const i=slot(r.py);if(r.py-6<top||r.py+6>bottom||bins.has(i)||chosen.some(q=>Math.abs(r.py-q.py)<13))return;
   chosen.push(r);bins.add(i);}
 if(pointer!==null&&Number.isFinite(pointer)){
   let closest:ScreenLevel|undefined,d=7;
   for(const r of rows){const a=Math.abs(pointer-r.py);if(a<d){d=a;closest=r;}}
   if(closest)add(closest);
 }
 for(const r of rows)if(r.prominent)add(r);
 return chosen;
}
