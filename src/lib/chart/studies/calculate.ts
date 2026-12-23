import {avg,autocorrelation,deviation,dfa,entropy,hurst,median,norm,rank,slope,sum,zscore} from "./statistics";
import {fullUtcVwap,isFullUtcVwap} from "./sessionVwap";
import {recursiveStudy} from "./recursive";
import {formulaKey} from "./definitions";
import {resolveStudyParameters} from "./parameters";

export type Sample = {
 t:number; open:number;high:number;low:number;close:number;volume:number;turnover:number;
 basis:number;funding:number;oi:number;notional:number;buy:number;sell:number;delta:number;
};
const ret=(b:Sample,a:Sample)=>b.close/a.close-1;
const trueRange=(b:Sample,a:Sample)=>Math.max(b.high,a.close)-Math.min(b.low,a.close);
const middle=(b:Sample)=>(b.high+b.low)*.5;
const percent=(b:Sample,a:Sample)=>(b.notional-a.notional)/a.notional;
const usable=(x:number)=>Number.isFinite(x)?x:null;
export function localStudy(id:string,params:Record<string,number>|undefined,source:Sample[],step:number){
 const key=formulaKey(id);
 if(isFullUtcVwap(key))return fullUtcVwap(source,step,key==="utc_session_vwap_distance");
 const {values,issue}=resolveStudyParameters(key,params);
 if(issue)return source.map(row=>({ts_open:new Date(row.t).toISOString(),value:null}));
 const recursive=recursiveStudy(key,source,step,name=>values[name]);
 if(recursive)return recursive;
 const isDfa=key==="dfa_2"||key==="dfa_2_fit_r2";
 const n=values.length??NaN;
 // An absent bar ends the warm-up window. The newest tail never reaches
 // across a missing bucket, even when the source omits the row completely.
 let start=0;
 return source.map((row,i)=>{
   if(!i||row.t-source[i-1].t!==step)start=i;
   // n returns need n+1 prices; do not silently cap the requested 120 to 119.
   const b=source.slice(Math.max(start,i-(isDfa&&Number.isInteger(n)?n:119)),i+1);
   const value=calculate(key,b,n);
   return {ts_open:new Date(row.t).toISOString(),value:usable(value)};
 });
}

function calculate(key:string,b:Sample[],n:number):number{
 const len=b.length,cur=b[len-1],prev=b[len-2];
 const {close:c,high:h,low:l,volume:v,basis,delta,oi,funding}=cur;
 const p=prev?.close,mid=middle(cur);
 switch(key){
   case "returns_1":return c/b[len-1-n]?.close-1;
   case "log_returns_1":return Math.log(c/b[len-1-n]?.close);
   case "roc":return 100*(c/b[len-1-n]?.close-1);
   case "rolling_midprice":return mid;
   case "spread":return (h-l)/mid;
   case "price_curvature":return (c-2*p+b[len-3]?.close)/c;
   case "volume_total_usd":return cur.turnover;
   case "oi":return oi;
   case "open_interest_usd":return cur.notional;
   case "funding_rate":return funding;
   case "funding_velocity":return funding-prev?.funding;
   case "basis":return basis;
   case "basis_velocity":return basis-prev?.basis;
   case "basis_expansion":return Math.abs(basis-prev?.basis);
   case "basis_bps":return 10000*basis/c;
   case "basis_compression":return 1/(1+Math.abs(basis)/c);
   case "cvd_delta":return delta;
   case "volume_imbalance_1":return (cur.buy-cur.sell)/(cur.buy+cur.sell);
   case "flow_pressure":return delta/v;
   case "liquidity_proxy":return cur.turnover/Math.max(Math.abs(c/p-1),1e-12);
   case "order_flow_proxy":return (c/p-1)*v;
   case "avwap_session":case "dist_from_vwap":{
     let quantity=0,weighted=0;
     for(let i=len-1;i>=0&&Math.floor(b[i].t/86400000)===Math.floor(cur.t/86400000);i--){
       const x=b[i];quantity+=x.volume;weighted+=(x.high+x.low+x.close)/3*x.volume;
     }
     const price=weighted/quantity;
     return key==="avwap_session"?price:10000*(c/price-1);
   }
   case "oi_delta":case "oi_delta_pct":case "oi_delta_usdt":case "oi_velocity":{
     if(!prev)return NaN;
     const seconds=(cur.t-prev.t)/1000,cap=seconds<=400?.15:seconds<=1200?.25:seconds<=4000?.4:seconds<=20000?.6:1.5;
     if(Math.abs(percent(cur,prev))>cap||!Number.isFinite(percent(cur,prev)))return NaN;
     if(key==="oi_delta_pct")return percent(cur,prev);
     if(key==="oi_delta_usdt")return cur.notional-prev.notional;
     if(key==="oi_delta")return oi-prev.oi;
     if(len<=n)return NaN;
     const w=b.slice(-n-1);
     if(w.slice(1).some((u,i)=>!(Math.abs(percent(u,w[i]))<=cap)))return NaN;
     return (oi-w[0].oi)/n;
   }
 }
 if(!Number.isInteger(n))return NaN;
 const x=b.slice(-n),hi=()=>Math.max(...x.map(a=>a.high)),lo=()=>Math.min(...x.map(a=>a.low));
 if(key.startsWith("funding_")){
   if(len<Math.min(10,n))return NaN;
   const w=x.map(a=>a.funding),z=zscore(w);
   if(key==="funding_percentile")return rank(w);
   if(key==="funding_zscore")return z;
   if(key==="funding_regime")return Math.sign(funding)*Math.abs(z);
   return Math.abs(z)>2?Math.abs(z):NaN;
 }
 if(key==="cvd_trend"||key==="cvd_divergence"){
   if(len<Math.min(n,10))return NaN;
   // Translating the input preserves the OLS slope and makes an exactly
   // constant reading zero even for decimals with round-off in the mean.
   const d=slope(x.map(u=>u.delta-x[0].delta));
   if(key==="cvd_trend")return d;
   const s=slope(x.map(u=>u.close-x[0].close));
   if(!Number.isFinite(d)||!Number.isFinite(s))return NaN;
   return Number((s>0&&d<0)||(s<0&&d>0));
 }
 if(key==="choppiness_index"){
   if(len<=n)return NaN;
   const tail=b.slice(-n-1),ranges=tail.slice(1).map((a,i)=>trueRange(a,tail[i]));
   return 100*Math.log(sum(ranges)/(hi()-lo()))/Math.log(n);
 }
 if(key==="hurst_exponent"||key==="fractal_dimension"||key.startsWith("dfa_")){
   const r=b.slice(1).map((a,i)=>Math.log(a.close/b[i].close)).slice(-n);
   if(!r.every(Number.isFinite))return NaN;
   if(key.startsWith("dfa_"))return n>=32&&r.length===n?dfa(r,key.endsWith("_r2")):NaN;
   return key==="hurst_exponent"?hurst(r):2-hurst(r);
 }
 const perBar = (f:(a:Sample)=>number)=>avg(x.map(f));
 if(len>=n)switch(key){
   case "position_in_range":return (c-lo())/(hi()-lo());
   case "dist_from_high":return 10000*(c/hi()-1);
   case "dist_from_low":return 10000*(c/lo()-1);
   case "fisher_30":return Math.atanh(Math.max(-.999,Math.min(.999,2*(mid-lo())/(hi()-lo())-1)));
   case "basis_percentile":return rank(x.map(a=>a.basis));
   case "volume_zscore":return zscore(x.map(a=>a.volume));
   case "cvd_zscore":return zscore(x.map(a=>a.delta));
   case "oi_momentum":case "oi_acceleration":case "momentum_slope":case "acceleration":{
     const field=key.startsWith("oi")?"oi":"close";
     const change=slope(x.map(a=>a[field]));
     if(!key.endsWith("acceleration"))return change;
     return len===n?NaN:change-slope(b.slice(-n-1,-1).map(a=>a[field]));
   }
   case "parkinson_vol":return perBar(a=>Math.log(a.high/a.low)**2/(4*Math.LN2));
   case "garman_klass_vol":return perBar(a=>.5*Math.log(a.high/a.low)**2-(2*Math.LN2-1)*Math.log(a.close/a.open)**2);
   case "rogers_satchell_vol":return perBar(a=>Math.log(a.high/a.close)*Math.log(a.high/a.open)+Math.log(a.low/a.close)*Math.log(a.low/a.open));
 }
 if(len>n){
   const w=b.slice(-n-1);
   switch(key){
     case "efficiency_ratio":return Math.abs(c-w[0].close)/sum(x.map((a,i)=>Math.abs(a.close-w[i].close)));
     case "trend_strength":return Math.abs(c-w[0].close)/(Math.max(hi(),w[0].high)-Math.min(lo(),w[0].low));
     case "amihud_illiquidity":return avg(x.map((a,i)=>Math.abs(ret(a,w[i]))/a.volume));
     case "kyle_lambda_approx":return slope(x.map((a,i)=>ret(a,w[i])),x.map(a=>a.delta));
     case "volatility_20":return deviation(x.map((a,i)=>Math.log(a.close/w[i].close)));
   }
 }
 if(len<=Math.min(20,n))return NaN;
 const returns=b.slice(1).map((a,i)=>Math.log(a.close/b[i].close)).slice(-n);
 if(!returns.every(Number.isFinite))return NaN;
 switch(key){
   case "realized_vol":return norm(returns);
   case "roll_mean":return avg(returns);
   case "roll_std":return deviation(returns);
   case "zscore":return zscore(returns);
   case "median":return median(returns);
   case "mad":{const m=median(returns);return median(returns.map(x=>Math.abs(x-m)));}
   case "entropy":return entropy(returns);
   case "percentile":return rank(returns);
   case "autocorr":return autocorrelation(returns);
   case "pacf":{const rho=autocorrelation(returns);return autocorrelation(returns.slice(1).map((x,i)=>x-rho*returns[i]));}
   case "vol_expansion":return returns.length>=20?norm(returns.slice(-20))/norm(returns):NaN;
   case "vol_percentile":return returns.length>=20?rank(returns.slice(19).map((_,i)=>norm(returns.slice(i,i+20)))):NaN;
   case "roll_skew":case "roll_kurtosis":{
     const m=avg(returns),s=deviation(returns),k=key==="roll_skew"?3:4;
     return avg(returns.map(u=>((u-m)/s)**k))-(k===3?0:3);
   }
   default:return NaN;
 }
}
