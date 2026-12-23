import type {OptionsChainSnapshot} from "./liveState";

/** Share only a recent *raw* GET for a public market snapshot; GEX and IV each
 * apply their own admission rules to it. In particular a 200 legacy/partial
 * snapshot is not promoted to complete merely because it was re-used.
 * Auth/network/timeout rejections are not cached; explicit refresh skips the
 * short warm window while still sharing any in-flight read.
 */
class RecentReads<T> {
  private warm=new Map<string,{value:T;until:number}>();
  private pending=new Map<string,Promise<T>>();
  constructor(private ttl=4_000,private max=8){}
  get(key:string,load:()=>Promise<T>):Promise<T> {
    const shared=this.pending.get(key);
    if(shared)return shared;
    const record=this.warm.get(key);
    if(record && Date.now()<record.until)return Promise.resolve(record.value);
    this.warm.delete(key);
    const task=Promise.resolve().then(load).then(value=>{
      this.warm.delete(key);this.warm.set(key,{value,until:Date.now()+this.ttl});
      while(this.warm.size>this.max)this.warm.delete(this.warm.keys().next().value!);
      return value;
    }).finally(()=>{this.pending.delete(key);});
    this.pending.set(key,task);return task;
  }
  refresh(key:string){this.warm.delete(key);}
}
const scoped=new WeakMap<object,{account:string;reads:RecentReads<OptionsChainSnapshot>}>();
export function snapshotReads(client:object,account:string){
  const found=scoped.get(client);if(found?.account===account)return found.reads;
  const reads=new RecentReads<OptionsChainSnapshot>();scoped.set(client,{account,reads});return reads;
}
