import {useMemo,useState} from "react";
import LiquidationChart from "@/components/liquidations/LiquidationChart";
import type {LiquidationMap} from "@/lib/liquidations/map";
import type {Print} from "@/lib/liquidations/prints";
import IndicatorDemo from "@/components/chart/guide/IndicatorDemo";
import ToolDemo from "@/components/chart/guide/ToolDemo";
import {OnchainContext} from "@/components/market/OnchainContext";
import type {OnchainOverview} from "@/lib/onchain";
import FanChart from "@/components/monteCarlo/FanChart";
import {ASOF,DAY,fixtures,type Scenario} from "./fixtures";
type Input={scenario:Scenario};
export function Indicators(){const [period,setPeriod]=useState(12);return <><IndicatorDemo source="custom.log_return_x" scenario="swing" params={{x:period}} color="#72c4b4" kind="line" levels={[0]} ru={false} captions={["Generated OHLC path, not a quotation.","Compare the change over the selected number of bars."]} slider={{min:2,max:30,value:period,step:1,label:"Lookback (bars)",onChange:setPeriod}}/><ToolDemo tool="trendline" ru={false}/></>}
export function liquidationFixture(scenario:Scenario){
  const cs=fixtures(scenario).candles,ts=cs.map(c=>c.at*1000),n=ts.length*64;
  const tile=(side:number)=>Float32Array.from({length:n},(_,i)=>{const bin=i%64,t=Math.floor(i/64),center=side>0?22+3*Math.sin(t/12):45+3*Math.cos(t/18);return (6+t%7)*Math.exp(-((bin-center)**2)/20)});
  const map:LiquidationMap={symbol:"DEMO",model:"fixture",version:"synthetic",range:"8h",computeBackend:"local arithmetic",computed_ms:0,as_of:ASOF,generated_at:ASOF,current_price:103,interval_ms:300000,timestamps:ts,price_edges:Array.from({length:65},(_,i)=>92+i*.32),shape:[ts.length,64],encoding:"synthetic-float32",tiles:{long:tile(1),short:tile(-1),confidence:new Float32Array(n).fill(.7),real_long:new Float32Array(n),real_short:new Float32Array(n),real_unknown:new Float32Array(n)},warnings:["Synthetic exercise; no live feed."],zones:[],candles:cs.map(c=>({timestamp:c.at*1000,open:c.open!,high:c.high!,low:c.low!,close:c.close!,volume:c.volume!})),venues:[],exposure:[],diagnostics:{calibrated:false,walk_forward_prints:0,zone_capture_notional_fraction:null,validation_state:"synthetic, not calibrated"}};
  const prints:Print[]=cs.filter((_,i)=>i%16===3).map((c,i)=>({timestamp:c.at*1000,price:c.close!,notional:250+25*i,side:i%2?"short":"long",exchange:"Fixture venue"}));return {map,prints}

}
export function Heatmap({scenario}:Input){
 const [zones,setZones]=useState(true);
 const {map,prints}=useMemo(()=>liquidationFixture(scenario),[scenario]);
 if(!map.candles.length)return <p>No candles or synthetic events supplied.</p>;
 return <><button className="switch" aria-pressed={zones} onClick={()=>setZones(!zones)}>{zones?"Hide estimated cells":"Show estimated cells"}</button><p>Cells are generated exposure. Dots are separately generated events, not exchange reports.</p><div style={{height:385}}><LiquidationChart map={map} mode="both" gain={1} showZones={zones} prints={prints} printScale={1} priceWindow={.1} targets={[]} selected={null} onSelectPrice={()=>{}} live={map.current_price} onFollowChange={()=>{}} focus={null} ru={false}/></div></>;
}
export function Fan({scenario}:Input){
 const {data,result}=useMemo(()=>{const cs=fixtures(scenario).candles,paths=Array.from({length:30},(_,j)=>Array.from({length:25},(_,i)=>100+.08*i+Math.sqrt(i)*1.4*Math.sin(j/3+i/7))),at=(q:number)=>paths[0].map((_,i)=>paths.map(p=>p[i]).sort((a,b)=>a-b)[Math.round(q*(paths.length-1))]);
 return {data:{symbol:"DEMO",points:cs.map(c=>({close:c.close!}))},result:{paths,bands:{p05:at(.05),p25:at(.25),p50:at(.5),p75:at(.75),p95:at(.95)},terminalValues:paths.map(p=>p.at(-1)!),terminal:{p50:at(.5).at(-1)!}}}},[scenario]);
 return data.points.length?<><p>Generated paths and cross-sectional quantiles. No fitted model and no price forecast.</p><FanChart dataset={data} result={result} className="fan-frame"/></>:<p>No initial observations supplied for this fixture.</p>
}
export function ChainContext({scenario}:Input){
 const x=useMemo<Pick<OnchainOverview,"sources"|"stablecoins"|"reserves"|"reserve_rules">>(()=>({sources:[],reserve_rules:{flow:"synthetic fixture only",jump_share:.4,exchanges:[]},
 reserves:scenario==="empty"?[]:[{asset:"BTC",balance:scenario==="partial"?null:72,as_of:ASOF,flow_last_day:null,flow_last_day_date:null,flow_7d:scenario==="partial"?null:2,flow_30d:3,flow_7d_z:null,excluded_days:0,history_from:null,chains:[],exchanges:[]}],
 stablecoins:scenario==="empty"?[]:[{coin:"all",chain:"ethereum",usd:125000,as_of:new Date(ASOF-DAY).toISOString(),change_1d:null,change_7d:scenario==="partial"?null:1.75,change_30d:null,change_90d:null,stale:scenario==="partial"}]}),[scenario]);
 return <><p>Synthetic records supplied to the on-chain panel; no provider was contacted.</p><OnchainContext ru={false} data={x}/></>;
}
