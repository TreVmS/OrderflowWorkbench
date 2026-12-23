import type {HlPositioning} from "./types";
export type LadderRow={price:number;long:number;short:number;gross:number;n:number;distance:number};
const finite=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
/** Match the Feed ladder contract: a price is the *rounded centre* of
 * a 0.25% mark-price bucket, not an actual execution or even an exact liqPx. */
export function positionLadder(read:HlPositioning|undefined,symbol:string,now:number){
 const result=(state:"missing"|"stale"|"invalid"|"ready",rows:LadderRow[]=[],mark:number|null=null)=>({state,rows,mark,
   positions:rows.reduce((n,r)=>n+r.n,0),max:rows.reduce((m,r)=>Math.max(m,r.gross),0)});
 const mark=read?.latest?.mark_px,ts=Date.parse(read?.as_of??""),cadence=read?.source?.round_seconds;
 if(!read||read.coin!==symbol||read.latest?.coin!==symbol||read.source?.coverage!=="tracked_addresses"||
  !finite(ts)||!finite(cadence)||cadence<=0||!finite(mark)||mark<=0||!Array.isArray(read.levels))return result("missing");
 if(ts>now+30000||now-ts>cadence*3000)return result("stale");
 const keys=new Set<number>(),rows:LadderRow[]=[];
 for(const cell of read.levels){
  if(!cell)return result("invalid");
  const {px:price,long_notional:long,short_notional:short,positions:n}=cell;
  if(!finite(price)||price<=0||!finite(long)||long<0||!finite(short)||short<0||!Number.isSafeInteger(n)||n<=0)return result("invalid");
  const pos=price/(mark*.0025),key=Math.round(pos),distance=(price-mark)/mark,gross=long+short;
  if(!finite(gross)||gross<=0||!finite(pos)||Math.abs(key-pos)>1e-5||keys.has(key)||Math.abs(distance)>.25+1e-8)return result("invalid");
  keys.add(key);rows.push({price,long,short,gross,n,distance});
 }
 return result("ready",rows.sort((a,b)=>b.price-a.price),mark);
}
