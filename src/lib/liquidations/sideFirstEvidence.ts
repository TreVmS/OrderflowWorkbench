const horizons=["1h","4h"] as const;
type Horizon=typeof horizons[number];
type Numbers={skill:number;ci90:[number,number];neitherModel:number;neitherObserved:number};
type Evidence={horizon:Horizon;verdict:"passed"|"not-verified"|"unreported"|"inconsistent";metrics:Numbers|null;scopeMissing:boolean};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const rate=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1;

/**
 * This legacy API describes both historical cohorts in "holdout", but puts
 * only the large cohort in result. Recognise that archived receipt before
 * assigning its sample scope; an old or different result cannot inherit it.
 * Store expected rounded values only as evidence for attribution, not as a
 * fallback: absent wire figures remain absent.
 */
const november={
 checked:"2026-11-09",
 holdout:"2026-11-06..09, 30 large and 30 small USDT perpetuals",
 signatures:{"1h":[.073,-.045,.215,.705,.744],"4h":[.023,-.054,.102,.359,.464]},
};

function statistics(v:unknown):Numbers|null{
 if(!record(v))return null;
 const {skill_vs_simple:s,skill_ci90:c,neither_predicted:p,neither_realised:o}=v;
 if(typeof s!=="number"||!Number.isFinite(s)||s>1||!Array.isArray(c)||c.length!==2||
    !c.every(x=>typeof x==="number"&&Number.isFinite(x))||c[0]>c[1]||c[1]>1||!rate(p)||!rate(o))return null;
 return {skill:s,ci90:[c[0],c[1]],neitherModel:p,neitherObserved:o};
}
function scopedNovember(row:Numbers,horizon:Horizon){
 return [row.skill,...row.ci90,row.neitherModel,row.neitherObserved]
   .every((x,i)=>Math.abs(x-november.signatures[horizon][i])<.0005);
}

/** Historical evidence only. This function intentionally has no access to the
 * selected symbol, live levels, or pressure probabilities. */
export function sideFirstEvidence(wire:unknown){
 const check=record(wire)?wire:null;
 const flags=record(check?.verified)?check.verified:{};
 const results=record(check?.result)?check.result:{};
 const date=typeof check?.checked==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(check.checked)&&Number.isFinite(Date.parse(check.checked))?check.checked:null;
 const archived=date===november.checked&&check?.holdout===november.holdout;
 const rows:Evidence[]=horizons.map(horizon=>{
   const stats=statistics(results[horizon]),metrics=archived&&stats&&scopedNovember(stats,horizon)?stats:null;
   const verdict=flags[horizon]===true?(metrics&&metrics.ci90[0]<=0?"inconsistent":"passed"):
     flags[horizon]===false?"not-verified":"unreported";
   return {horizon,verdict,metrics,scopeMissing:stats!==null&&metrics===null};
 });
 return {date,rows,documentedLarge:rows.some(r=>r.metrics!==null)};
}
