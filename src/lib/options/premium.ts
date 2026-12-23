/** The chart wire format uses base-equivalent option premium; native API keeps its currency. */
export function optionPremiumBase(price:number,underlyingUsd:number,symbol:string,quoteCurrency?:unknown):number|null {
  if(!Number.isFinite(price)||price<0)return null;
  const [base,settlement]=symbol.toUpperCase().split("-")[0].split("_");
  if(!base)return null;
  const currency=typeof quoteCurrency==="string"&&quoteCurrency.trim()?quoteCurrency.trim().toUpperCase():(settlement??base);
  if(currency==="USDC"||currency==="USD")return Number.isFinite(underlyingUsd)&&underlyingUsd>0?price/underlyingUsd:null;
  return currency===base?price:null; // no exchange rate supplied for another quote currency
}
