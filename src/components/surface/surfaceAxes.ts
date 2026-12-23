/** Geometry and tick labels for both projections. Full coordinate strings stay available for inspection. */
import type { Grid3D } from "./Surface3D";
export const SURFACE_MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

export const linearPositions = (values:readonly number[])=>{
  const span=values.at(-1)!-values[0];
  return values.length>1&&span>0&&values.every((v,i)=>Number.isFinite(v)&&(i===0||v>values[i-1])) ?
    values.map(v=>(v-values[0])/span) : undefined;
};

export function xFraction(grid:Pick<Grid3D,"xLabels"|"xPos">,c:number) {
  if(grid.xLabels.length<2)return .5;
  const left=Math.max(0,Math.min(grid.xLabels.length-1,Math.floor(c)));
  const right=Math.min(grid.xLabels.length-1,left+1);
  const p=grid.xPos;
  return p?.length===grid.xLabels.length ?
    p[left]+(p[right]-p[left])*Math.max(0,Math.min(1,c-left)) : c/(grid.xLabels.length-1);
}

export function strikeMarker(values:readonly number[],reference:number):number|null{
  const c=values.findIndex(k=>k>=reference);
  if(c<1 || reference>=values.at(-1)!)return null;
  return c-1+(reference-values[c-1])/(values[c]-values[c-1]);
}

/** Center the endpoints within their first/last bands, keeping real strike spacing between centers. */
export function mapColumns(grid:Pick<Grid3D,"xLabels"|"xPos">) {
  const n=grid.xLabels.length;
  if(n<2) return {centers:n?[.5]:[],bounds:n?[0,1]:[0]};
  const pad=1/(2*n),centers=Array.from({length:n},(_,c)=>pad+(1-2*pad)*xFraction(grid,c));
  return {centers,bounds:[0,...centers.slice(1).map((center,i)=>(center+centers[i])/2),1]};
}

export function mapColumn(boundaries:readonly number[],fraction:number) {
  if(fraction<0||fraction>=1||!Number.isFinite(fraction))return -1;
  let lo=0,hi=boundaries.length-1;
  if(hi<1)return -1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(fraction<boundaries[mid])hi=mid;else lo=mid;}
  return lo;
}

export type TextTick = {x:number;y:number;text:string;align:"left"|"right"|"center";color?:string; maxWidth?:number};
export type TextBox = {x:number;y:number;right:number;bottom:number};
export function arrangeTicks(ticks:readonly TextTick[], width:number,height:number, measure:(s:string)=>number) {
  const taken:TextBox[]=[];
  return ticks.flatMap(t=>{
    const w=measure(t.text);
    if(w<=0||!Number.isFinite(w)||w>(t.maxWidth??Infinity))return [];
    const x=t.x-(t.align==="left"?0:t.align==="right"?w:w/2);
    const box={x,y:t.y-7,right:x+w,bottom:t.y+7};
    if(box.x<5||box.y<3||box.right>width-5||box.bottom>height-3||
      taken.some(b=>box.x<b.right+7&&box.right>b.x-7&&box.y<b.bottom+1&&box.bottom>b.y-1))return [];
    taken.push(box);return [{...t,textLeft:x,box}];
  });
}

/** Try the endpoints and midpoint first; the available rectangles decide how many labels fit. */
export function candidateTicks(values:readonly number[],narrow:boolean) {
  if(!values.length)return [];
  const min=values[0],max=values.at(-1)!;
  const at=(ratio:number)=>values.reduce((best,p,i)=>Math.abs(values[best]-(min+(max-min)*ratio))>Math.abs(p-(min+(max-min)*ratio))?i:best,0);
  return [...new Set((narrow?[0,1,.5,.25,.75]:[0,1,.5,.25,.75,.125,.375,.625,.875]).map(at))];
}

const shortNumber=new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:1});
export function compactStrike(label:string){
  const n=Number(label.replaceAll(",",""));
  return Number.isFinite(n)&&Math.abs(n)>=1000 ? shortNumber.format(n) : label;
}
