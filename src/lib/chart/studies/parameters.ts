import {formulaKey,windows} from "./definitions";

export type ParameterRange={name:string;fallback:number;min:number;max:number};
export type ParameterIssue={kind:"range";field:ParameterRange}|{kind:"macd_order"};

const macd=new Set(["macd","macd_signal","macd_histogram"]);
const dfa=new Set(["dfa_2","dfa_2_fit_r2"]);
const recurrenceLength=new Set(["atr","atr_normalized_14","atr_distance","rsi"]);
const twoObservations=new Set([
 // Sample variance requires n−1 > 0. A valid sample may still have zero
 // variance (and a valid funding shock can still be quiet).
 "roll_std","roll_skew","roll_kurtosis","zscore","volume_zscore","cvd_zscore","volatility_20",
 "funding_zscore","funding_regime","funding_shock",
 // OLS needs at least two input observations; ln(1) cannot normalise choppiness.
 "momentum_slope","acceleration","oi_momentum","oi_acceleration","cvd_trend","cvd_divergence",
 "kyle_lambda_approx","autocorr","choppiness_index",
]);
function minLength(key:string){
 if(dfa.has(key))return 32; // current DFA implementation's full-return window
 if(["hurst_exponent","fractal_dimension"].includes(key))return 20; // two R/S scales: 10 and 20
 if(["vol_expansion","vol_percentile"].includes(key))return 20; // an RV(20) must fit
 if(key==="pacf")return 3; // the AR(1) residuals must have at least two observations
 if(twoObservations.has(key))return 2;
 return 1;
}

export function checkStudyParameters(fields:readonly ParameterRange[],values:Record<string,number>):ParameterIssue|null{
 for(const field of fields){
   const x=values[field.name];
   if(!Number.isInteger(x)||x<field.min||x>field.max)return {kind:"range",field};
 }
 if(fields.some(f=>f.name==="fast")&&!(values.fast<values.slow))return {kind:"macd_order"};
 return null;
}

/** One source of truth for the built-in editor and worker. Missing parameters
 * still use the same defaults and unknown legacy keys are ignored, never rewritten. */
export function resolveStudyParameters(id:string,params:Record<string,number>|undefined){
 const key=formulaKey(id);
 const fields=Object.entries(windows(key)).map(([name,fallback]):ParameterRange=>{
    if(macd.has(key)){
      const range=name==="slow"?[2,90]:name==="fast"?[1,60]:[1,30];
      return {name,fallback,min:range[0],max:range[1]};
    }
    const max=name==="smooth"?60:recurrenceLength.has(key)||dfa.has(key)?120:119;
    return {name,fallback,min:name==="length"?minLength(key):1,max};
 });
 const values=Object.fromEntries(fields.map(({name,fallback})=>[name,params?.[name]??fallback]));
 return {fields,values,issue:checkStudyParameters(fields,values)};
}
