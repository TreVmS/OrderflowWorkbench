import type {SymbolPickerEntry} from "@/lib/api/types";

export function displayPair(s:string){return /^[A-Z0-9]+$/.test(s)?s.replace(/(USDT|USDC|USD|EUR)$/,"/$1"):s;}
const norm=(s:string)=>s.toUpperCase().replace(/[^A-Z0-9]/g,"");
export function marketCodeIdentity(raw:string){
 const code=raw.trim().toUpperCase();const m=code.match(/^([A-Z0-9]+)[-_/]([A-Z0-9]+)(?:[-_/]|$)/);
 return m?m[1]+m[2]:norm(code);
}
export function observedContractType(code:string):"perpetual"|"future"|"spot"|"option"|null{
 const bits=code.trim().toUpperCase().split(/[-_/]/);
 if(bits.includes("PERPETUAL")||bits.includes("PERP")||bits.includes("SWAP"))return "perpetual";
 if(bits.includes("SPOT"))return "spot";
 if(bits.includes("OPTION")||((bits.at(-1)==="C"||bits.at(-1)==="P")&&bits.length>=4))return "option";
 if(bits.includes("FUTURE")||bits.includes("FUTURES")||bits.includes("DELIVERY"))return "future";
 return null; // USDT is a quote currency, not evidence of the instrument type.
}
export function instrumentMatches(catalog:readonly SymbolPickerEntry[],query:string,current:string|null){
 const q=norm(query),favorites=["BTCUSDT","ETHUSDT","SOLUSDT"];
 const rank=(s:string)=>{const base=displayPair(s).split("/")[0];if(q)return q===s?0:base===q?1:s.startsWith(q)?2:3;return s===current?-1:favorites.includes(s)?favorites.indexOf(s):4;};
 if(query.trim()&&!q)return [];
 const seen=new Set<string>();
 return catalog.filter(x=>{if(!x||typeof x.symbol!=="string"||!x.symbol||seen.has(x.symbol)||!norm(x.symbol).includes(q))return false;seen.add(x.symbol);return true;}).sort((a,b)=>rank(a.symbol)-rank(b.symbol)||a.symbol.localeCompare(b.symbol));
}
export function moveChoice(symbols:readonly string[],current:string|null,step:number){
 if(!symbols.length)return null;
 const i=current?symbols.indexOf(current):-1;
 return symbols[Math.min(symbols.length-1,Math.max(0,i<0?0:i+step))];
}
