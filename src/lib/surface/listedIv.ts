import {interpSmile, listExpiries, selectRows, type ChainRow, type SmilePoint, type Surface} from "@/lib/options/analytics";
import {positive} from "@/lib/options/observations";
import {monotoneCubic} from "@/lib/quant/numerics";
import {quoteAge} from "@/lib/options/quoteQuality";

export type Anchor = SmilePoint & {sym:string; ts:number};
export type MissingMark="forward"|"side"|"time"|"mark";
export type BlockedAnchor={strike:number;reason:MissingMark};
export type IvCell = {kind:"outside"|"gap"|"unpriced";blocked?:BlockedAnchor} |
  {kind:"quote"|"interpolated";left:Anchor;right:Anchor};
export type ListedIv = Surface & {
  evidence:IvCell[][];
  forward:number;
  /** A horizontal mesh edge is valid only between samples from the same run of fresh quotes. */
  joinX:boolean[][];
  omittedStrikes:number;
  coverage:{expiry:string;listed:number;observed:number;outside:number;gaps:number}[];
};

function newest(a:ChainRow,b:ChainRow) {
  return b.ts-a.ts || a.sym.localeCompare(b.sym,"en");
}

/** Input order must not select the IV. Inverse and linear markets can list the
 * same strike. Use one timestamped mark and keep its exact symbol for inspection. */
export function observedSmile(rows:ChainRow[], now:number, ttl:number) {
  const recent=rows.filter(r=>quoteAge(r.ts,now,ttl)==="fresh").sort(newest);
  const fwd=recent.find(r=>positive(r.fwd))?.fwd;
  const listed=[...new Set(rows.map(r=>r.strike))].sort((a,b)=>a-b);
  const anchors=new Map<number,Anchor>();
  if (positive(fwd)) {
    for (const r of recent) {
      if (!positive(r.iv) || anchors.has(r.strike) || r.kind!==(r.strike>=fwd?1:-1)) continue;
      anchors.set(r.strike,{strike:r.strike,iv:r.iv,call:r.kind===1?r.iv:null,put:r.kind===-1?r.iv:null,sym:r.sym,ts:r.ts});
    }
  }
  // A listed strike without a fresh OTM mark separates two independent splines.
  const runs:Anchor[][]=[];
  let block:Anchor[]=[];
  for(const strike of listed) {
    const a=anchors.get(strike);
    if (!a) {block=[];continue;}
    if (!block.length) runs.push(block);
    block.push(a);
  }
  const byStrike=new Map<number,ChainRow[]>();for(const r of rows){const a=byStrike.get(r.strike);if(a)a.push(r);else byStrike.set(r.strike,[r]);}
  const missing=new Map<number,MissingMark>();for(const k of listed){if(anchors.has(k))continue;
    const side=positive(fwd)?(k>=fwd?1:-1):null;
    const otm=byStrike.get(k)!.filter(r=>r.kind===side);
    missing.set(k,side===null?'forward':!otm.length?'side':!otm.some(r=>quoteAge(r.ts,now,ttl)==='fresh')?'time':'mark');
  }
  return {listed,runs,anchors,fwd,missing};
}

export type LocalIvCurve = { t:number; h:number; mL:number; mR:number };
/** Recreate only the displayed, selected interval. Adjacent IVs are insufficient:
 * the full contiguous observed run also determines both limited tangents.
 * Nothing is fetched or exported; gaps and other series must not enter the fit. */
export function inspectIvSegment(rowsOfDisplayedExpiry:ChainRow[], now:number, ttl:number,
  strike:number, expected:number, left:Anchor, right:Anchor):LocalIvCurve|null {
  if(!(strike>left.strike && strike<right.strike) || !positive(expected))return null;
  const runs=observedSmile(rowsOfDisplayedExpiry,now,ttl).runs;
  for(const run of runs){
    const i=run.findIndex(a=>a.strike===left.strike);
    if(i<0)continue;
    const pair=[run[i],run[i+1]], original=[left,right];
    if(!pair.every((a,k)=>a&&a.strike===original[k].strike&&a.sym===original[k].sym&&a.ts===original[k].ts&&a.iv===original[k].iv))return null;
    const xs=run.map(a=>Math.log(a.strike));
    // interpSmile drops non-increasing log coordinates. Refuse an ambiguous
    // sub-ULP coordinate rather than crediting it to a different raw quote.
    if(xs.some((x,j)=>!Number.isFinite(x)||(j>0&&x<=xs[j-1])))return null;
    const h=xs[i+1]-xs[i],t=(Math.log(strike)-xs[i])/h;
    if(!(t>0&&t<1&&Number.isFinite(h)&&h>0))return null;
    let tangents:LocalIvCurve|null=null;
    const curve=monotoneCubic(xs,run.map(a=>a.iv),m=>{
      if(Number.isFinite(m[i])&&Number.isFinite(m[i+1]))tangents={t,h,mL:m[i],mR:m[i+1]};
    });
    return curve(Math.log(strike))===expected?tangents:null;
  }
  return null;
}

/** Keep an inspectable regular lattice and include exact listed strikes when possible.
 * The bounded supplement never changes any previous coordinate or invents a quote. */
export function quotedStrikeAxis(uniform: number[], listed: number[], cap: number) {
  const known = new Set(uniform);
  const extra = [...new Set(listed)].filter(k=>Number.isFinite(k)&&k>=uniform[0]&&k<=uniform.at(-1)!&&!known.has(k)).sort((a,b)=>a-b);
  const available=Math.max(0,cap-uniform.length);
  const n=Math.min(available,extra.length);
  const chosen=n===extra.length?extra:n===0?[]:n===1?[extra[Math.floor(extra.length/2)]]:
    Array.from({length:n},(_,i)=>extra[Math.round(i*(extra.length-1)/(n-1))]);
  return {strikes:[...uniform,...chosen].sort((a,b)=>a-b),omitted:extra.length-chosen.length};
}

export function buildListedIv(all:ChainRow[],now:number,ttl:number,range=.30,maxDte=180,cols=48,
  options?: {includeListedStrikes:boolean}):ListedIv|null {
  const rows=selectRows(all,{maxDte},now);
  const expiries=listExpiries(rows,now);
  const front=expiries[0];
  const forward=rows.filter(r=>r.exp===front?.label && positive(r.fwd) && quoteAge(r.ts,now,ttl)==="fresh")
    .sort(newest)[0]?.fwd;
  if (!positive(forward) || cols<2 || range<=0 || range>=1) return null;
  const lo=forward*(1-range),hi=forward*(1+range);
  const uniform=Array.from({length:cols},(_,i)=>i===cols-1?hi:lo+(hi-lo)*i/(cols-1));
  const {strikes,omitted}=options?.includeListedStrikes ? quotedStrikeAxis(uniform,rows.map(r=>r.strike),
    Math.min(384,Math.floor(16384/Math.max(1,expiries.length)))) : {strikes:uniform,omitted:0};
  const coverage:ListedIv["coverage"]=[],evidence:IvCell[][]=[],joinX:boolean[][]=[];
  let min=Infinity,max=-Infinity;
  const iv=expiries.map(expiry=>{
    const {listed,runs,anchors,missing}=observedSmile(rows.filter(r=>r.exp===expiry.label),now,ttl);
    const cells:IvCell[]=[];
    const status={expiry:expiry.label,listed:listed.length,observed:anchors.size,outside:0,gaps:0};
    const edges:boolean[]=[];
    let before:Anchor[]|undefined;
    coverage.push(status);evidence.push(cells);joinX.push(edges);
    return strikes.map((k,c)=>{
      const prior=before;before=undefined;
      if(c)edges[c-1]=false;
      if (k<listed[0] || k>listed[listed.length-1]) {status.outside++;cells.push({kind:"outside"});return null;}
      const run=runs.find(s=>s[0].strike<=k && s[s.length-1].strike>=k);
      if (!run) {
        let first:number|undefined;for(const s of missing.keys())if(first===undefined||Math.abs(s-k)<Math.abs(first-k))first=s;
        status.gaps++;cells.push({kind:anchors.size?"gap":"unpriced",...(first===undefined?{}:{blocked:{strike:first,reason:missing.get(first)!}})});return null;
      }
      const i=run.findIndex(a=>a.strike>=k);
      const right=run[i],left=right.strike===k ? right : run[i-1];
      const v=left===right ? right.iv : interpSmile(run,k);
      if (!positive(v)) {status.gaps++;cells.push({kind:"gap"});return null;}
      min=Math.min(min,v);max=Math.max(max,v);
      before=run;if(c)edges[c-1]=prior===run;
      cells.push({kind:left===right?"quote":"interpolated",left,right});
      return v;
    });
  });
  return Number.isFinite(min) ? {expiries,strikes,iv,min,max,evidence,coverage,forward,joinX,omittedStrikes:omitted} : null;
}
