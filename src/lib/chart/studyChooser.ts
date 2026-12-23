export type StudyOrigin="metrics"|"custom"|"readings";
export type StudyEntry={id:string;root:StudyOrigin;family:string;label:string;description?:string|null;locked?:boolean;unit?:string|null};
export type StudyChange={id:string;root:StudyOrigin;wanted:boolean};
export type StudyDraft=Record<string,StudyChange>;
export const studyKey=(root:StudyOrigin,id:string)=>root+":"+id;
export function stageStudy(prev:StudyDraft,item:Pick<StudyEntry,"root"|"id"|"locked">,onChart:boolean,wanted:boolean):StudyDraft{
 if(item.locked)return prev;const key=studyKey(item.root,item.id),copy={...prev};
 const base=item.root==="custom"?false:onChart;
 if(wanted===base)delete copy[key];else copy[key]={id:item.id,root:item.root,wanted};return copy;
}
const words=(s:string):string[]=>s.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
export function chartStudySearch(entries:readonly StudyEntry[],query:string){
 const q=words(query);if(!q.length)return [];
 const scored=entries.map((x,i)=>{const title=words(x.label),code=words(x.id),family=words(x.family),desc=words(x.description??"");
  let score=0;for(const p of q){if(title.includes(p)||code.includes(p))score+=0;
   else if(title.some(z=>z.startsWith(p))||code.some(z=>z.startsWith(p)))score+=1;
   else if(family.some(z=>z.startsWith(p)))score+=3;
   else if(p.length>=3&&desc.some(z=>z.startsWith(p)))score+=6;else return null;}
  if(x.label.toLowerCase()===query.trim().toLowerCase()||x.id.toLowerCase()===query.trim().toLowerCase())score-=2;
  return {x,i,score};
 }).filter((v):v is NonNullable<typeof v>=>v!==null);
 return scored.sort((a,b)=>a.score-b.score||a.i-b.i).map(v=>v.x);
}
