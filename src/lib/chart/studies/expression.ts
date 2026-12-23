import type {Expression} from "@/lib/terminal/account";

type Column=Float64Array;
const unary=new Set(["abs","log","sqrt","pos","neg"]);
const binary=new Set(["+","-","*","/","max","min"]);
const windows=new Set(["sma","sum","stdev","rv","ema","lag"]);
function fail():never{throw new Error("Invalid formula or parameter.");}
const finite=(x:number)=>Number.isFinite(x)?x:NaN;
function rolling(key:string,a:Column,n:number){
 const out=new Float64Array(a.length).fill(NaN);
 let offset=0,total=0,mean=0,squares=0,prev=NaN;
 // Update the bounded window with Welford's add/remove formulas.
 for(let i=0;i<a.length;i++){
   const x=a[i];
   if(!Number.isFinite(x)){offset=i+1;total=mean=squares=0;prev=NaN;continue;}
   const size=i-offset;
   if(key==="lag"){if(size>=n)out[i]=a[i-n];continue;}
   if(key==="rv"){
     if(x<=0){offset=i+1;total=0;continue;}
     if(size)total+=Math.log(x/a[i-1])**2;
     if(size>n)total-=Math.log(a[i-n]/a[i-n-1])**2;
     if(size>=n)out[i]=finite(Math.sqrt(Math.max(0,total)));
     continue;
   }
   if(size>=n){
     const old=a[i-n];
     total-=old;
     if(n===1){mean=squares=0;}
     else {const next=mean+(mean-old)/(n-1);squares-=(old-mean)*(old-next);mean=next;}
   }
   total+=x;
   const d=x-mean;
   mean+=d/Math.min(size+1,n);
   squares+=d*(x-mean);
   if(size+1<n)continue;
   if(key==="ema")prev=Number.isFinite(prev)?prev+2*(x-prev)/(n+1):mean;
   out[i]=finite(key==="ema"?prev:key==="sma"?mean:key==="sum"?total:n>1?Math.sqrt(Math.max(0,squares)/(n-1)):NaN);
 }
 return out;
}

/** Interpreter for data returned by the studio. No code generation or property paths. */
export function evaluate(tree:Expression,cols:Record<string,Column>,parameters:Record<string,number>,allowWindows=true){
 const length=Object.values(cols)[0]?.length??0;
 if(!length||length>25_000||Object.values(cols).some(c=>!(c instanceof Float64Array)||c.length!==length))fail();
 if(Object.keys(parameters).length>8||Object.values(parameters).some(v=>!Number.isFinite(v)||Math.abs(v)>1e6))fail();
 let budget=96,rolls=4;
 function scalar(node:Expression){
   if(!node||typeof node!=="object"||Object.keys(node).length!==1)fail();
   if("number" in node&&Number.isFinite(node.number)&&Math.abs(node.number)<=1e9)return node.number;
   if("parameter" in node&&typeof node.parameter==="string"&&Object.hasOwn(parameters,node.parameter))return parameters[node.parameter];
   return fail();
 }
 function visit(node:Expression,depth:number):Column{
   if(!node||typeof node!=="object"||depth>12||--budget<0)fail();
   if("input" in node){
     if(typeof node.input!=="string"||Object.keys(node).length!==1||!Object.hasOwn(cols,node.input))fail();
     return cols[node.input];
   }
   if(!("op" in node))return new Float64Array(length).fill(scalar(node));
   const {op,args}=node;
   if(Object.keys(node).length!==2||!Array.isArray(args)||args.length!==(unary.has(op)?1:2))fail();
   if(windows.has(op)){
     const n=scalar(args[1]);
     if(!allowWindows||--rolls<0||!Number.isInteger(n)||n<1||n>250)fail();
     return rolling(op,visit(args[0],depth+1),n);
   }
   if(!unary.has(op)&&!binary.has(op))fail();
   const a=visit(args[0],depth+1),b=args.length>1?visit(args[1],depth+1):undefined;
   return a.map((x,i)=>{
     if(!Number.isFinite(x)||(b&&!Number.isFinite(b[i])))return NaN;
     const y=b?.[i]??NaN;
     switch(op){
       case "abs":return Math.abs(x);
       case "neg":return -x;
       case "pos":return x;
       case "log":return finite(Math.log(x));
       case "sqrt":return Math.sqrt(x);
       case "+":return finite(x+y);
       case "-":return finite(x-y);
       case "*":return finite(x*y);
       case "/":return finite(x/y);
       case "min":return Math.min(x,y);
       case "max":return Math.max(x,y);
       default:return fail();
     }
   });
 }
 return visit(tree,0);
}
