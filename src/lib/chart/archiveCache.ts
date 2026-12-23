import type {Bar} from "@/lib/api/types";
import type {ArchiveProgress} from "./archiveHistory";

export type ArchiveSnapshot={key:string;progress:ArchiveProgress;rows:Bar[];done:boolean;pages:number;checkedAt:number|null};
export type ArchiveSession=Readonly<{id:number;account:string;signal:AbortSignal}>;
export type ArchivePermission=Readonly<{revision:number;refused:boolean}>;
export type ArchiveLease=Readonly<{session:ArchiveSession;series:string;permission:ArchivePermission}>;
const INACTIVE_TTL=10*60_000, MAX_SERIES=4, MAX_ROWS=150_000;
const ALLOWED:ArchivePermission={revision:0,refused:false};
export function archiveErrorStatus(e:unknown){return Number((e as {status?:number}|null)?.status)||0;}
export function archiveAccessRefused(e:unknown){const status=archiveErrorStatus(e);return status===401||status===403;}

/** Navigation memory belongs to a single already-authorized renderer session.
 * The API remains responsible for authorization. No credentials or storage keys
 * are used to partition the cache; closing a session physically empties it. */
export class SessionArchiveCache<T extends {rows:readonly unknown[]}> {
 private session:ArchiveSession|null=null;
 private controller:AbortController|null=null;
 private serial=0;
 private version=0;
 private readonly changes=new Set<()=>void>();
 private readonly permissions=new Map<string,ArchivePermission>();
 private readonly cache=new Map<string,{when:number;value:T}>();
 constructor(private readonly now=()=>Date.now()){}
 subscribe=(f:()=>void)=>{this.changes.add(f);return ()=>{this.changes.delete(f);};};
 snapshot=()=>this.version;
 serverSnapshot=()=>0;
 private changed(){this.version++;for(const f of this.changes)f();}
 getSession(){return this.session;}
 permission(series:string){return this.permissions.get(series)??ALLOWED;}

 setAccount(account:string|null){
   if((this.session?.account??null)===account)return;
   const previous=this.controller;
   this.controller=account?new AbortController():null;
   this.session=account&&this.controller?{id:++this.serial,account,signal:this.controller.signal}:null;
   this.cache.clear();this.permissions.clear();previous?.abort();
   this.changed();
 }
 private current(lease:ArchiveLease){
   return lease.session===this.session&&lease.permission===this.permission(lease.series);
 }
 usable(lease:ArchiveLease){return this.current(lease)&&!lease.permission.refused;}
 read(lease:ArchiveLease){
   if(!this.usable(lease))return null;
   const entry=this.cache.get(lease.series);
   if(!entry||this.now()-entry.when>=INACTIVE_TTL){this.cache.delete(lease.series);return null;}
   return entry.value;
 }
 remember(lease:ArchiveLease,value:T){
   if(!this.usable(lease))return;
   const key=lease.series,when=this.now();
   this.cache.delete(key);if(value.rows.length>MAX_ROWS)return;
   this.cache.set(key,{when,value});
   let n=0,i=0;
   for(const [k,v] of [...this.cache].reverse()){
     if(when-v.when>=INACTIVE_TTL||i>=MAX_SERIES||n+v.value.rows.length>MAX_ROWS){this.cache.delete(k);continue;}
     n+=v.value.rows.length;i++;
   }
 }
 refuse(lease:ArchiveLease){
   if(!this.usable(lease))return;
   this.cache.delete(lease.series);
   this.permissions.set(lease.series,{revision:lease.permission.revision+1,refused:true});
   this.changed();
 }
 /** Only an explicit retry of the same source can start a new scan after refusal.
  * This does not re-enable a still-refused tail or resurrect a cached result. */
 retry(lease:ArchiveLease){
   if(!this.current(lease)||!lease.permission.refused)return;
   this.permissions.set(lease.series,{revision:lease.permission.revision+1,refused:false});
   this.changed();
 }
}

export const archiveNavigation=new SessionArchiveCache<ArchiveSnapshot>();
