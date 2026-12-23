import type {OhlcvBar} from "@/lib/customMetrics/compute";
import type {DemoScenario} from "./indicatorGuide";

/**
 * Deterministic synthetic OHLCV for the indicator and tool demos. Same scenario and seed give the
 * same bars, so a card always plays the same story and tests can pin it.
 */
function rng(seed:number){let a=seed>>>0;return()=>{a=(a+0x6d2b79f5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function gauss(r:()=>number){const u=Math.max(1e-9,r()),v=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}

const START=Date.UTC(2026,0,5,0,0);
export const DEMO_BAR_STEP_MS=5*60_000;
export const VWAP_DEMO_ANCHOR=Date.UTC(2026,5,1); // Monday and the first of a month.

/** Drift and volatility of bar i of n for each scenario. */
function shape(s:DemoScenario,i:number,n:number,cycles:number):{drift:number;vol:number}{
 const x=i/n;
 switch(s){
  case "trend":return {drift:x<.75?.0018:-.0002,vol:.0035};
  case "range":return {drift:.0015*Math.sin(x*Math.PI*6),vol:.003};
  case "burst":{const hot=x>.45&&x<.7;return {drift:hot?(x<.56?-.004:.003):.0002,vol:hot?.013:.0025};}
  default:return {drift:.0045*Math.sin(x*Math.PI*cycles+.3),vol:.004};
 }
}

/** `cycles`: half-waves of the swing over the series (the range uses it for its slow wobble). */
export function demoBars(scenario:DemoScenario,n=180,seed=7,cycles=n/42,start=START):OhlcvBar[]{
 const r=rng(seed+scenario.length*101);
 const out:OhlcvBar[]=[];let close=100;
 for(let i=0;i<n;i++){
  const {drift,vol}=shape(scenario,i,n,cycles);
  // Range: pull back toward 100 so the series oscillates around a mean.
  const pull=scenario==="range"?(100-close)*.09/100:0;
  const open=close;
  const ret=drift+pull+vol*gauss(r);
  close=Math.max(1,open*Math.exp(ret));
  const wick=vol*open*(.3+r()*.9);
  const high=Math.max(open,close)+wick*r();
  const low=Math.min(open,close)-wick*r();
  const volume=Math.round((800+r()*400)*(1+Math.abs(ret)/vol*.6)*(vol/.004));
  out.push({ts_open:new Date(start+i*DEMO_BAR_STEP_MS).toISOString(),open,high,low,close,volume});
 }
 return out;
}

export const demoBarTime=(i:number)=>START+i*DEMO_BAR_STEP_MS;
