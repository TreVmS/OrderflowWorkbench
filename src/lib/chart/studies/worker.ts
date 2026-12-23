import {analyze,type Job} from "./engine";
self.onmessage=({data}:{data:{job:Job;id:number}})=>{
 try{self.postMessage({id:data.id,result:analyze(data.job)});}
 catch{self.postMessage({id:data.id,error:true});}
};
