import {type ChainRow,type OptTrade} from "@/lib/options/analytics";
import type {NativeCandle} from "@/lib/chart/nativeMath";
import type {MarketRow} from "@/lib/marketBoard";
import type {VarHorizon} from "@/lib/labs/types";
import type {Grid3D} from "@/components/surface/Surface3D";
// Deliberately fictitious asset names, fixed UTC clock, no imported observations, wallets or prices.
export const ASOF=Date.UTC(2030,0,3,12),DAY=86400000,SPOT=100;
export type Scenario="complete"|"partial"|"empty";
export function fixtures(scenario:Scenario) {
 const partial=scenario==="partial",empty=scenario==="empty";
 const candles:NativeCandle[]=Array.from({length:empty?0:96},(_,i)=>{const a=100+Math.sin(i/9)*3+i*.06,b=a+Math.sin(i/3)*.65;return {at:Math.floor(ASOF/1000)-(95-i)*300,open:a,close:b,high:Math.max(a,b)+.6,low:Math.min(a,b)-.5,volume:10+i%17};}).filter((_,i)=>!partial||i%11!==1);
 const rows:ChainRow[]=[];
 if(!empty)for(const d of [14,28,56,84])for(const k of [80,85,90,95,100,105,110,115,120])for(const kind of [1,-1] as const){
  const expTs=ASOF+d*DAY,exp=new Date(expTs).toLocaleDateString("en-GB",{timeZone:"UTC",day:"numeric",month:"short",year:"2-digit"}).replaceAll(" ","").toUpperCase();
  const gap=partial&&k===110,iv=34+d*.04+Math.abs(k-SPOT)*.2,delta=kind===1?.5-(k-SPOT)/65:-.5-(k-SPOT)/65;
  rows.push({sym:`DEMO-${exp}-${k}-${kind===1?'C':'P'}`,exp,expTs,strike:k,kind,iv:gap?null:iv,bidIv:gap?null:iv-1.2,askIv:iv+1.2,delta:gap?null:delta,gamma:gap?null:.012*Math.exp(-((k-100)**2)/560),vega:.07,theta:-.001,oi:gap?null:12+k%19+d%9,fwd:SPOT+.02*d,mark:.025+Math.max(0,kind*(SPOT-k))/SPOT,bid:.02,ask:.03,volume:3,ts:ASOF});}
 const tape:OptTrade[]=rows.slice(0,30).map((r,i)=>({id:"case-"+i,ts:ASOF-(30-i)*60000,sym:r.sym,exp:r.exp,expTs:r.expTs,strike:r.strike,kind:r.kind,side:i%3===0?-1:1,size:1+(i%7),price:r.mark,iv:r.iv,index:100,block:false,timeSource:"receipt",unitUsd:2,premium:2*(1+i%7),signed:partial&&i%7===0?null:(i%3?-1:1)*(2+i%7),legacy:false}));
 const board:MarketRow[]=Array.from({length:empty?0:20},(_,i)=>({symbol:"DEMO"+String(i+1).padStart(2,"0"),price:88+i,chg24:partial&&i%5===0?null:i%9-4,vol24:300+i*45,oi:100+i*30,funding:(i%3-1)*.0001,ts:new Date(ASOF).toISOString()}));
 const values=Array.from({length:empty?0:192},(_,i)=>100+9*Math.sin(i/5)*Math.cos(i/17));
 const z=Array.from({length:4},(_,j)=>Array.from({length:9},(_,i)=>empty||partial&&(i+j)%5===0?null:33+j*1.7+(i-4)**2*.38));
 const grid:Grid3D={xLabels:Array.from({length:9},(_,i)=>String(80+i*5)),xValues:Array.from({length:9},(_,i)=>80+5*i),yLabels:["14d","28d","56d","84d"],z,xTitle:"Strike",yTitle:"Expiry",zTitle:"Fixture IV",zFormat:v=>v.toFixed(2)+"%",ramp:"iv",units:{x:"unit",y:"days",z:"%"},origin:(r,c)=>(r+c)%3===1?"interpolated":"quoted",xMarker:4,referenceLabel:"Fixture spot"};
 const risk:VarHorizon[]=empty?[]:["1h","4h","24h"].map((h,i)=>({horizon:h,steps:i+1,paths:100,levels:[.95,.99].map(c=>({confidence:c,var_pct:1+i+(c-.95)*10,es_pct:2+i+(c-.95)*10,var:100,es:200,intrahorizon_var_pct:2+i,intrahorizon_var:150})),histogram:{edges_pct:[-3,-2,-1,0,1,2,3],counts:[3,10,26,34,19,8]},p_loss:.39,expected_pct:.16}));
 return {candles,rows,tape,board,values,grid,risk};
}
