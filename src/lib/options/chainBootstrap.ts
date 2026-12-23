/** Fixture URI for the versioned option-chain wire contract. Never a production endpoint. */
export function chainPath(underlying:string):string {
 if(!/^[A-Z0-9]{2,10}$/.test(underlying))throw new Error("Invalid option underlying.");
 return "/fixtures/options/chain?underlying="+encodeURIComponent(underlying)+"&wire=2";
}
/** Decode one initial option-chain response using the caller-provided fixture reader. */
export async function readInitialChain<T>(underlying:string, decode:(r:Response)=>Promise<T>, get:typeof fetch, timeout=8000):Promise<T>{
 const url=chainPath(underlying);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try {
   const response=await get(url,{cache:"no-store",credentials:"omit",signal:controller.signal});
   return await decode(response);
 } finally {clearTimeout(timer);}
}
