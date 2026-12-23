type Listing = {underlying:string;status:string;listed_contracts:number};
export function listedAssets(data:Listing[]|undefined) {
  if (!Array.isArray(data)) return [];
  return [...new Set(data.filter(r => r?.status === "listed" && r.listed_contracts > 0 &&
    typeof r.underlying === "string" && /^[A-Z0-9]{2,10}$/.test(r.underlying)).map(r => r.underlying))]
    .sort((a,b) => rank(a) - rank(b) || a.localeCompare(b));
}
function rank(asset:string) {
  return asset === "BTC" ? 0 : asset === "ETH" ? 1 : asset === "SOL" ? 2 : 3;
}

