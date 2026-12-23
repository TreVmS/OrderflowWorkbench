import type {Job,Result} from './engine';
type Work={id:number;key:string;job:Job};
type Answer={id:number;result?:Result;error?:boolean};
const failed=():Result=>({series:[],issues:[{name:'Indicators',cause:'invalid'}]});
/** Backfill can supply a large new history while an expensive study is running.
 * Do not clone every intermediate snapshot into the browser Worker queue. The
 * main thread retains one newest replacement; the in-flight answer can still
 * paint the already-read prefix for the SAME selection before work continues. */
export class LatestStudies {
 private next=0;private active:Work|null=null;private waiting:Work|null=null;private dead=false;private broken=false;
 constructor(private readonly send:(message:Pick<Work,'id'|'job'>)=>void,private readonly publish:(key:string,result:Result)=>void){}
 private run(work:Work){this.active=work;try{this.send({id:work.id,job:work.job});}catch{this.fail();}}
 offer(key:string,job:Job){if(this.dead)return;if(this.broken){this.publish(key,failed());return;}const w={id:++this.next,key,job};if(this.active)this.waiting=w;else this.run(w);}
 receive(reply:Answer){
  const w=this.active;if(this.dead||!w||reply.id!==w.id)return;
  const next=this.waiting;this.active=null;this.waiting=null;
  if(!next||next.key===w.key){this.publish(w.key,reply.result&&!reply.error?reply.result:failed());}
  if(next&&!this.dead)this.run(next);
 }
 fail(){if(this.dead)return;this.broken=true;const newest=this.waiting??this.active;this.active=this.waiting=null;if(newest)this.publish(newest.key,failed());}
 stop(){this.dead=true;this.active=null;this.waiting=null;}
}
