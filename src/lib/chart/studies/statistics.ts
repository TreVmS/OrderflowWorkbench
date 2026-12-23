export const sum=(x:number[])=>x.reduce((s,a)=>s+a,0);
export const avg=(x:number[])=>sum(x)/x.length;
export const norm=(x:number[])=>Math.sqrt(x.reduce((s,v)=>s+v*v,0));
export function deviation(x:number[]){
 const m=avg(x);
 return Math.sqrt(sum(x.map(a=>(a-m)**2))/(x.length-1));
}
export function median(x:number[]){
 const s=x.slice().sort((a,b)=>a-b);
 return (s[Math.ceil(s.length/2)-1]+s[Math.floor(s.length/2)])/2;
}
export const rank=(x:number[])=>100*x.filter(a=>a<x[x.length-1]).length/x.length;
export const zscore=(x:number[])=>(x[x.length-1]-avg(x))/deviation(x);
export function slope(y:number[],x=y.map((_,i)=>i)){
 const m=avg(x),n=avg(y);
 let cov=0,sq=0;
 for(let i=0;i<y.length;i++){const dx=x[i]-m;cov+=dx*(y[i]-n);sq+=dx*dx;}
 return cov/sq;
}
export function autocorrelation(x:number[]){
 const m=avg(x);
 let den=0,num=0;
 for(let i=0;i<x.length;i++){den+=(x[i]-m)**2;if(i)num+=(x[i]-m)*(x[i-1]-m);}
 return num/den;
}
export function entropy(x:number[]){
 const min=Math.min(...x),range=Math.max(...x)-min;
 if(range<1e-15)return 0;
 const hist=Array(10).fill(0);
 for(const v of x)hist[Math.min(9,Math.floor(10*(v-min)/range))]++;
 return -sum(hist.map(count=>count?(count/x.length)*Math.log(count/x.length):0));
}
function cumulative(x:number[]){
 let v=0;const m=avg(x);
 return x.map(a=>v+=a-m);
}
export function hurst(x:number[]){
 const scale:number[]=[],logs:number[]=[];
 for(const w of [10,20,40,80]){
   const ratios:number[]=[];
   for(let i=0;i+w<=x.length;i+=w){
     const chunk=x.slice(i,i+w),p=cumulative(chunk),s=deviation(chunk);
     if(s>0)ratios.push((Math.max(0,...p)-Math.min(0,...p))/s);
   }
   if(ratios.length){scale.push(Math.log(w));logs.push(Math.log(avg(ratios)));}
 }
 return Math.min(1,Math.max(0,slope(logs,scale)));
}

// On equally spaced samples the bases 1, x and x² − mean(x²) are
// orthogonal after centering. Cache the normalized bases for each scale.
const basisCache=new Map<number,number[][]>();
function basis(n:number){
 const cached=basisCache.get(n);
 if(cached)return cached;
 const x=Array.from({length:n},(_,i)=>i-(n-1)/2);
 const terms=[x.map(()=>1),x,x.map(v=>v*v-(n*n-1)/12)].map(a=>{
   const d=norm(a);return a.map(u=>u/d);
 });
 basisCache.set(n,terms);
 return terms;
}
export function dfa(x:number[],fit:boolean){
 const profile=cumulative(x);
 const scales:number[]=[],errors:number[]=[];
 for(const n of [4,6,8,12,16,24,32,48,64,80,96]){
   if(2*n>x.length)break;
   let sse=0,count=0;
   const b=basis(n);
   for(let offset=0;offset+n<=x.length;offset+=n){
     for(const start of [offset,x.length-offset-n]){
       const dot=b.map(v=>v.reduce((s,a,j)=>s+a*profile[start+j],0));
       for(let j=0;j<n;j++){
         const resid=profile[start+j]-dot[0]*b[0][j]-dot[1]*b[1][j]-dot[2]*b[2][j];
         sse+=resid*resid;
       }
       count+=n;
     }
   }
   if(sse>0){scales.push(Math.log(n));errors.push(.5*Math.log(sse/count));}
 }
 if(scales.length<4)return NaN;
 const alpha=slope(errors,scales);
 if(!fit)return alpha;
 const a=avg(scales),m=avg(errors);
 return 1-sum(errors.map((v,i)=>(v-m-alpha*(scales[i]-a))**2))/sum(errors.map(v=>(v-m)**2));
}
