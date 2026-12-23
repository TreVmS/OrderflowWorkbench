export type SeasonEvidenceRow = { n:number; low:number|null; high:number|null; p:number|null; q:number|null; significant:boolean };
export type SeasonEvidenceState = "no-estimate"|"not-tested"|"not-passed"|"passed";
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
export const isProbability = (n: unknown): n is number => finite(n) && n>=0 && n<=1;

/** Identify what was available in the wire response without re-running or
 * inferring a test. Zero is a valid observation, never a placeholder. */
export function seasonEvidence(row:SeasonEvidenceRow|undefined,value:number|null|undefined) {
  const estimate=finite(value)?(value===0?0:value):null;
  const interval=estimate!==null&&finite(row?.low)&&finite(row?.high)&&row.low<=row.high ? [row.low,row.high] as const : null;
  const q=isProbability(row?.p)&&isProbability(row?.q)?row.q:null;
  const state:SeasonEvidenceState=estimate===null?"no-estimate":q===null?"not-tested":row?.significant===true?"passed":"not-passed";
  return {estimate,interval,q:state==="no-estimate"?null:q,state,n:row?.n??0};
}

export function seasonEvidenceLabel(state:SeasonEvidenceState,ru=false) {
  const names:Record<SeasonEvidenceState,[string,string]>={
    "no-estimate":["No estimate","Нет оценки"],"not-tested":["Not tested","Не проверено"],
    "not-passed":["Tested · did not pass FDR","Проверено · не прошло FDR"],"passed":["Passed FDR","Прошло FDR"],
  };
  return names[state][ru?1:0];
}

export function seasonNumber(value:number|null,unit:string,digits=1,signed=false) {
  return value===null?"—":`${signed&&value>0?"+":""}${value.toFixed(digits)}${unit}`;
}
