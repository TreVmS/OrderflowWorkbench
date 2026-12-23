/** In-memory workspace navigation state only; never an API key, account or quote.
 * Scoped by underlying and discarded when the Options workspace is closed.
 */
export type ContractView={
 q:string;kind:string;oi:string;spread:string;sort:string;fresh:boolean;allFields:boolean;selected:string;details:boolean;pageIndex:number;pageSize:number;
 outerTop:number;gridTop:number;gridLeft:number;anchor:string;anchorOffset:number;
};
export const freshContractView=():ContractView=>({q:"",kind:"all",oi:"",spread:"",sort:"expiry",fresh:false,allFields:false,selected:"",details:false,pageIndex:0,pageSize:50,outerTop:0,gridTop:0,gridLeft:0,anchor:"",anchorOffset:0});
export class ContractViewCache{
 private readonly entries=new Map<string,ContractView>();
 get(underlying:string):ContractView{return {...(this.entries.get(underlying)??freshContractView())};}
 set(underlying:string,v:ContractView){this.entries.delete(underlying);this.entries.set(underlying,{...v});if(this.entries.size>16){const first=this.entries.keys().next().value;if(first)this.entries.delete(first);}}
}

export const PAGE_SIZES=[25,50,100,200] as const;
export function contractPage(count:number,requested:number,size:number){
 const n=PAGE_SIZES.includes(size as typeof PAGE_SIZES[number])?size:50;
 const pages=Math.max(1,Math.ceil(count/n)),index=Math.min(pages-1,Math.max(0,Number.isFinite(requested)?Math.floor(requested):0));
 const start=index*n;return {size:n,index,pages,start,end:Math.min(count,start+n)};
}
