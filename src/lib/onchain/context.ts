import {CHAIN_ORDER,type OnchainReserve,type OnchainStable} from "../onchain";
export type SupplySeries=OnchainStable["coin"];
export const supplyUnit=(s:SupplySeries)=>s==="all"?"USD":s;
export const contextNumber=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const stamp=(x:unknown):x is number=>contextNumber(x)&&x>0&&x<=8.64e15;
const utcDay=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
export function utcStamp(x:unknown){return stamp(x)?new Date(x).toISOString().slice(0,16).replace("T"," ")+" UTC":"—";}
/** Feed's historical `usd` wire name has two meanings. For a selected token the
 * collector reads totalCirculating.peggedUSD (token units), whereas `all` reads
 * totalCirculatingUSD.peggedUSD (USD for the entire USD-pegged source universe). */
export function supplySnapshots(rows:OnchainStable[],series:SupplySeries){
 const chains=["all",...CHAIN_ORDER.filter(v=>v!=="bitcoin")];
 return chains.map(chain=>{
  const match=rows.filter(v=>v?.coin===series&&v.chain===chain);
  const r=match.length===1&&utcDay(match[0].as_of)?match[0]:null;
  return {chain,unit:supplyUnit(series),asOf:r?.as_of??null,amount:r&&contextNumber(r.usd)&&r.usd>=0?r.usd:null,
   change:r&&contextNumber(r.change_7d)?r.change_7d:null,stale:r?.stale===true};
 });
}
/** The overview returns at most the 12 largest published exchange details per asset;
 * these rows are not guaranteed to sum to the separately supplied overall balance. */
export function reserveDetail(r:OnchainReserve){
 const rows=Array.isArray(r.exchanges)?r.exchanges:[];
 const names=new Set<string>(),duplicates=new Set<string>();
 for(const row of rows){const n=row?.exchange?.trim().toLowerCase();if(n){if(names.has(n))duplicates.add(n);names.add(n);}}
 return rows.flatMap(row=>{
  const key=row?.exchange?.trim();
  return key&&!duplicates.has(key.toLowerCase())&&contextNumber(row.balance)&&row.balance>=0&&stamp(row.as_of)?
    [{exchange:key,balance:row.balance,asOf:row.as_of}]:[];
 }).sort((a,b)=>b.balance-a.balance||a.exchange.localeCompare(b.exchange));
}
