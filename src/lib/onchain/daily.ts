import type {OnchainSeries} from "../onchain";

export const assets=["ETH","BTC","USDT","USDC"] as const;
export type FlowAsset=typeof assets[number];
export const network=(asset:FlowAsset)=>asset==="BTC"?"bitcoin":"ethereum";
export const HOUR=3600000,DAY=24*HOUR;
export const floorDay=(ms:number)=>Math.floor(ms/DAY)*DAY;
export type FlowDay={day:number;hours:number;inbound:number|null;outbound:number|null;net:number|null};

function index(read:OnchainSeries,asset:FlowAsset,metric:OnchainSeries["metric"]){
 const chain=network(asset);
 if(read.metric!==metric||read.asset!==asset||read.chain!==chain||read.interval!=="1h"||
    read.source!==(chain==="bitcoin"?"mempool":"eth_rpc")||!Array.isArray(read.points)){
   throw new Error("Unexpected Feed transfer series");
 }
 const result=new Map<number,number|null>();
 for(const entry of read.points){
   if(!Array.isArray(entry))continue;
   const [at,value]=entry;
   if(!Number.isSafeInteger(at)||at%HOUR!==0)continue;
   if(!Number.isFinite(value)||(metric!=="transfers_net"&&value<0)||(result.has(at)&&result.get(at)!==value))result.set(at,null);
   else result.set(at,value);
 }
 return result;
}

/** One pair of same-network observations per closed UTC hour. Missing hours
 * invalidate that entire day. A complete day can still have partial block and
 * wallet coverage. An explicit zero only describes the thresholded source. */
export function dailyFlows(asset:FlowAsset,incoming:OnchainSeries,outgoing:OnchainSeries,days:number,now:number):FlowDay[]{
 const a=index(incoming,asset,"transfers_to_cex"),b=index(outgoing,asset,"transfers_from_cex");
 const end=floorDay(now);
 return Array.from({length:days},(_,i)=>{
   const day=end-(days-i)*DAY;
   let hours=0,inbound=0,outbound=0;
   for(let time=day;time<day+DAY;time+=HOUR){
     const x=a.get(time),y=b.get(time);
     if(x==null||y==null)continue;
     hours++;inbound+=x;outbound+=y;
   }
   return hours===24&&Number.isFinite(inbound+outbound)?{day,hours,inbound,outbound,net:inbound-outbound}:
     {day,hours,inbound:null,outbound:null,net:null};
 });
}

export function reportedDailyNet(asset:FlowAsset,series:OnchainSeries,days:number,now:number):FlowDay[]{
 const small=index(series,asset,"transfers_net"),end=floorDay(now);
 return Array.from({length:days},(_,i)=>{
   const day=end-(days-i)*DAY;let hours=0,net=0;
   for(let t=day;t<day+DAY;t+=HOUR){const v=small.get(t);if(v!=null){hours++;net+=v;}}
   return {day,hours,inbound:null,outbound:null,net:hours===24&&Number.isFinite(net)?net:null};
 });
}
type Read=(u:string,init:RequestInit)=>Promise<Response>;
const oldGateway=new WeakMap<Read,number>();
class NoSplit extends Error{}
export async function readTransfers(asset:FlowAsset,signal:AbortSignal,get:Read,now=Date.now()){
 async function read(metric:string):Promise<OnchainSeries>{
   const params=new URLSearchParams({asset,chain:network(asset),metric,days:"31"});
   const r=await get("/fixtures/onchain/series?"+params,{signal,cache:"no-store"});
   if(!r.ok){
    if(r.status===400&&(await r.json().catch(()=>null))?.error==="unknown metric")throw new NoSplit();
    throw Error("Feed transfer history unavailable");
   }
   return r.json();
 }
 if((oldGateway.get(get)??0)<=now){
   // A previous official gateway supplied the signed net series, but didn't
   // expose inbound/outbound separately. A denied/failed read is NOT that
   // capability response, even if the other half returned "unknown metric".
   const pair=await Promise.allSettled([read("transfers_to_cex"),read("transfers_from_cex")]);signal.throwIfAborted();
   if(pair[0].status==="fulfilled"&&pair[1].status==="fulfilled"){
      return {days:dailyFlows(asset,pair[0].value,pair[1].value,30,now),mode:"paired" as const};
   }
   for(const v of pair)if(v.status==="rejected"&&!(v.reason instanceof NoSplit))throw v.reason;
   oldGateway.set(get,now+15*60_000);
 }
 const series=await read("transfers_net");signal.throwIfAborted();
 return {days:reportedDailyNet(asset,series,30,now),mode:"reported-net" as const};
}
