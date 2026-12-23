import type {MetricSpec} from "@/lib/api/types";
import type {Edition} from "@/lib/terminal/account";
import {metricBrowseGroup} from "@/lib/metricBrowseGroups";

export type Input="oi"|"funding_pred"|"cvd"|"basis"|"ohlcv";
type Row=[id:string,name:string,formula:string,period?:number,inputs?:Input[],unit?:string];
const oi:Input[]=["oi"], funding:Input[]=["funding_pred"], basis:Input[]=["basis"],flow:Input[]=["cvd"];
// n is the exposed window length. An absent input is never inferred from price.
const rows:Row[]=[
 ["returns_1","Simple return","C / lag(C,n) − 1",1],
 ["log_returns_1","Log return","ln(C / lag(C,n))",1],
 ["roc","Rate of change","100 × (C / lag(C,n) − 1)",10,[],"%"],
 ["rolling_midprice","Bar midpoint","(H + L) / 2"],
 ["spread","Relative range","(H − L) / midpoint"],
 ["price_curvature","Price curvature","(C − 2 × C₋₁ + C₋₂) / C"],
 ["atr","ATR · Wilder","Wilder mean of max(H − L, |H − C₋₁|, |L − C₋₁|)",14],
 ["atr_normalized_14","ATR / close","ATR(n) / C",14],
 ["atr_distance","Change in ATR units","(C − C₋₁) / ATR(n)",14],
 ["rsi","RSI · smoothed","SMA(smooth, Wilder RSI(n, close)); no value until the price first moves",17],
 ["macd","MACD · line","EMA(C,fast) − EMA(C,slow)"],
 ["macd_signal","MACD · signal","EMA(MACD,signal)"],
 ["macd_histogram","MACD · histogram","MACD − signal"],
 ["fisher_30","Fisher transform","atanh(2 × (midpoint − lowest L) / range − 1)",30],
 ["parabolic_sar","Parabolic SAR","SAR + AF × (extreme − SAR), AF step 0.02, cap 0.2"],
 ["utc_session_vwap","Session VWAP · UTC","Candle HLC3 weighted by base volume from 00:00 UTC. Requires every closed chart candle since midnight; a missing bar means no result. Not trade-by-trade VWAP."],
 ["utc_session_vwap_distance","Session VWAP distance · UTC","10⁴ × (C / full UTC-session candle VWAP − 1). Requires uninterrupted closed bars starting at 00:00 UTC.",0,[],"bp"],
 ["avwap_session","VWAP · last 120 bars in UTC day (legacy)","Original saved study: Σ(HLC3 × V) / ΣV of the latest ≤120 contiguous candles within the UTC day. Can start after midnight or a gap; not full-session VWAP."],
 ["dist_from_vwap","VWAP distance · last 120 UTC bars (legacy)","Original saved study: 10⁴ × (C / legacy candle VWAP − 1) using the latest ≤120 contiguous bars in the UTC day.",0,[],"bp"],
 ["volume_total_usd","Turnover","Quote volume reported for this candle"],
 ["volume_zscore","Volume z-score","(V − mean(V,n)) / sd(V,n)",20],
 ["trend_strength","Trend strength","|C − lag(C,n)| / range(n+1)",20],
 ["efficiency_ratio","Efficiency ratio · close","|C − lag(C,n)| / Σ|ΔC|",20],
 ["choppiness_index","Choppiness","100 × log(ΣTR / range) / log(n)",14],
 ["momentum_slope","Price slope","OLS slope of close over n bars",20],
 ["acceleration","Price acceleration","Change in OLS slope of close",20],
 ["position_in_range","Range position","(C − lowest L) / range",20],
 ["dist_from_high","Distance from high","10⁴ × (C / highest H − 1)",20,[],"bp"],
 ["dist_from_low","Distance from low","10⁴ × (C / lowest L − 1)",20,[],"bp"],
 ["volatility_20","Log return deviation","Sample sd of log returns",20],
 ["realized_vol","Realized volatility · unscaled","√Σ log(C / C₋₁)²",48],
 ["parkinson_vol","Parkinson variance","mean(ln(H/L)² / (4 ln 2))",20],
 ["garman_klass_vol","Garman–Klass variance","mean(½ ln(H/L)² − (2 ln 2 − 1) ln(C/O)²)",20],
 ["rogers_satchell_vol","Rogers–Satchell variance","mean(ln(H/C) ln(H/O) + ln(L/C) ln(L/O))",20],
 ["vol_percentile","Volatility percentile","Rank of RV(20) within n returns",48,[],"%"],
 ["vol_expansion","Volatility expansion","RV(20) / RV(n)",48],
 ["liquidity_proxy","Liquidity proxy","Turnover / max(|return|, 10⁻¹²)"],
 ["order_flow_proxy","Flow proxy","Simple return × volume"],
 ["amihud_illiquidity","Amihud · base volume","mean(|return| / V)",20],
 ["hurst_exponent","Hurst · rescaled range","Slope of ln(mean R/S) against ln(block size)",100],
 ["fractal_dimension","Fractal dimension","2 − Hurst(R/S)",100],
 ["dfa_2","DFA-2","Slope of ln(RMS quadratic detrending error) against ln(scale), on exactly n consecutive closed log returns (32–120). No partial warm-up.",120],
 ["dfa_2_fit_r2","DFA-2 fit","R² of DFA-2 on exactly n consecutive closed log returns (32–120). Gaps restart warm-up.",120],
 ["roll_mean","Mean log return","mean(r,n)",48],
 ["roll_std","Log return standard deviation","sd(r,n)",48],
 ["roll_skew","Log return skewness","mean(((r − mean(r)) / sd(r))³)",48],
 ["roll_kurtosis","Log return excess kurtosis","mean(((r − mean(r)) / sd(r))⁴) − 3",48],
 ["entropy","Entropy","−Σ p ln p, 10 equal-width log return bins",48],
 ["percentile","Log return percentile","100 × count(r < latest r) / available returns",48,[],"%"],
 ["zscore","Log return z-score","(r − mean(r,n)) / sd(r,n)",48],
 ["median","Median log return","median(r,n)",48],
 ["mad","Median absolute deviation","median(|r − median(r)|)",48],
 ["autocorr","Lag-one correlation","Lag-one autocorrelation of log returns",48],
 ["pacf","Residual correlation","Lag-one autocorrelation of AR(1) residuals",48],
 ["oi","Open interest · units","Open interest in base units",0,oi],
 ["open_interest_usd","Open interest · notional","Open interest value in quote units",0,oi],
 ["oi_delta","OI change","Δ open interest in base units",0,oi],
 ["oi_delta_usdt","OI notional change","Δ open interest value",0,oi],
 ["oi_delta_pct","Relative OI change","Δ open interest value / previous value",0,oi],
 ["oi_velocity","OI velocity","mean(ΔOI,n)",3,oi],
 ["oi_momentum","OI momentum","OLS slope of OI",20,oi],
 ["oi_acceleration","OI acceleration","Change in OI slope",20,oi],
 ["funding_rate","Predicted funding","Predicted funding rate for this contract",0,funding],
 ["funding_velocity","Funding change","Δ predicted funding",0,funding],
 ["funding_percentile","Funding percentile","Percentile rank of funding",48,funding,"%"],
 ["funding_zscore","Funding z-score","(F − mean(F,n)) / sd(F,n)",48,funding],
 ["funding_regime","Funding regime","sign(F) × |z(F)|",48,funding],
 ["funding_shock","Funding shock","|z(F)| when |z(F)| > 2",48,funding],
 ["basis","Basis","Mark − index",0,basis],
 ["basis_velocity","Basis change","Δ basis",0,basis],
 ["basis_expansion","Basis expansion","|Δ basis|",0,basis],
 ["basis_percentile","Basis percentile","Percentile rank of basis",48,basis,"%"],
 ["basis_bps","Relative basis","10⁴ × basis / close",0,["basis","ohlcv"],"bp"],
 ["basis_compression","Basis compression","1 / (1 + |basis| / close)",0,["basis","ohlcv"]],
 ["cvd_delta","Taker delta","Buy quantity − sell quantity for one bar",0,flow],
 ["volume_imbalance_1","Volume imbalance","(buys − sells) / (buys + sells)",0,flow],
 ["cvd_zscore","Delta z-score","z(taker delta,n)",20,flow],
 ["cvd_trend","Delta trend","OLS slope of taker delta",20,flow],
 ["cvd_divergence","Price and delta divergence","1 only when close and taker delta have strictly opposite OLS slopes; a flat slope does not diverge",20,["cvd","ohlcv"]],
 ["flow_pressure","Flow pressure","Taker delta / volume",0,["cvd","ohlcv"]],
 ["kyle_lambda_approx","Kyle’s lambda · estimate","OLS slope of returns against taker delta",20,["cvd","ohlcv"]],
];
const aliases:Record<string,string>={
 rsi_17_sma_14:"rsi",rsi_smoothing:"rsi",atr_14_wilder:"atr",macd_12_26_9:"macd",macd_histogram_12_26_9:"macd_histogram",
 oi_usdt:"open_interest_usd",open_interest_value:"open_interest_usd",funding:"funding_rate",
 volume_zscore_20:"volume_zscore",realized_vol_48:"realized_vol",realized_volatility:"realized_vol",
 dfa2_alpha:"dfa_2",dfa2_r2:"dfa_2_fit_r2",cvd:"cvd_delta",volume_delta:"cvd_delta",turnover:"volume_total_usd",
};
export const formulaKey=(key:string)=>Object.hasOwn(aliases,key)?aliases[key]:key;
const table=new Map(rows.map(row=>[row[0],row]));
export function formula(key:string){return table.get(formulaKey(key));}
export const inputsFor=(key:string)=>formula(key)?.[4]??[];
export function windows(key:string):Record<string,number>{
 const row=formula(key);
 if(!row)return {};
 if(row[0].startsWith("macd"))return {fast:12,slow:26,signal:9};
 if(row[0]==="rsi")return {length:17,smooth:14};
 return row[3]?{length:row[3]}:{};
}
const expandingReturns=new Set([
 "realized_vol","roll_mean","roll_std","roll_skew","roll_kurtosis","entropy","percentile","zscore","median","mad","autocorr","pacf",
]);
/** Existing saved semantics: n is the maximum on expanding warm-up
 * studies. Document their short estimates instead of relabelling them full. */
function warmupDescription(id:string){
 if(id==="cvd_trend"||id==="cvd_divergence"||["funding_percentile","funding_zscore","funding_regime","funding_shock"].includes(id))
   return "Uses up to n consecutive observations; provisional until n, with at least min(n, 10) observations.";
 if(id==="hurst_exponent"||id==="fractal_dimension")
   return "Uses up to n consecutive log returns; provisional until n, with at least 20 returns and two valid block sizes.";
 if(id==="vol_expansion"||id==="vol_percentile")
   return "Uses up to n consecutive log returns; provisional until n, with at least 20 returns for RV(20).";
 if(expandingReturns.has(id))
   return "Uses up to n consecutive log returns; provisional until n, with at least min(n, 20) returns.";
 return "";
}
export function chartCatalog(library:Edition[]):MetricSpec[]{
 const list:MetricSpec[]=rows.map(([id,label,formula,,input,unit])=>{
   const note=warmupDescription(id);
   return {
     id,label,description:note?formula+". "+note:formula,family:metricBrowseGroup({id,label}),column:input?.length?"Gold":"OHLCV",field_path:[],feature_key:null,
     default_render:/delta|histogram|acceleration|returns_|curvature/.test(id)?"histogram":"line",scale:null,unit:unit??null,
   };
 });
 for(const {id,version,author,definition:d} of library)list.push({
   id:"studio."+id,label:d.name+" · v"+version,description:author+" · "+d.formula+" · "+d.inputs.join(", ")+" · "+d.description,
   column:"Studio",family:"Studio",feature_key:null,field_path:[],default_render:"line",scale:null,unit:d.unit||null,
 });
 return list;
}
