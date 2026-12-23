import {pathToFileURL} from "node:url";
import {FootprintEngine} from "../src/lib/orderflow/footprint.ts";
import type {FootprintHistory, WireTrade} from "../src/lib/orderflow/wire.ts";

export const origin = Date.UTC(2025,0,15,12);
export const venues = [{exchange:"synthetic-A",native:"DEMO",sizeMultiplier:1,tickSize:1},{exchange:"synthetic-B",native:"DEMO",sizeMultiplier:1,tickSize:1}];
export function emptyHistory(cutoff=origin-1):FootprintHistory {
  return {symbol:"DEMO",code:"D",step:1,from:origin,to:cutoff,venues,rows:[],ohlc:[],bars:[],liquidations:[],cellsFrom:origin,retentionMinutes:60};
}
export function generateTape():WireTrade[]{
  return [[origin+100,100,2,1,0],[origin+200,100,1,-1,1],[origin+300,101,4,1,0],[origin+350,101,1,-1,0],[origin+400,102,3,-1,1]];
}
export function footprint() {
  const e=new FootprintEngine(venues,1,{tfMinutes:1,rowMult:1});
  e.loadHistory(emptyHistory());
  e.addTrades(generateTape());
  return e.bars()[0];
}
function html() {
  const b=footprint();
  const max=Math.max(1,...b.cells.flatMap(c=>[c.buy,c.sell]));
  const rows=b.cells.map(c=>`<tr><th>${c.price.toFixed(0)}</th><td><meter aria-label="aggressive buys" min="0" max="${max}" value="${c.buy}"></meter> ${c.buy}</td><td><meter aria-label="aggressive sells" min="0" max="${max}" value="${c.sell}"></meter> ${c.sell}</td><td>${c.trades}</td></tr>`).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OrderflowWorkbench · Synthetic footprint</title><style>body{background:#121824;color:#edf3fb;font:17px/1.45 system-ui,sans-serif;max-width:680px;margin:6vh auto;padding:20px}h1{font-size:clamp(28px,6vw,48px);line-height:1.05}table{border-collapse:collapse;width:100%}td,th{padding:10px 5px;text-align:right;border-bottom:1px solid #536173}th:first-child{text-align:left}meter{width:clamp(35px,10vw,90px);accent-color:#00b29c}</style><main><p>ORDERFLOWWORKBENCH / OFFLINE EXAMPLE</p><h1>One minute of synthetic order flow</h1><p>Five generated trades, two invented venues. This is not a market feed. Each row groups aggressive buys and sells at the same price.</p><table><thead><tr><th>Price</th><th>Bought</th><th>Sold</th><th>Trades</th></tr></thead><tbody>${rows}</tbody></table><p>Buy volume: ${b.buy} · Sell volume: ${b.sell} · Delta: ${b.delta}</p></main></html>\n`;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if(process.argv.includes("--html"))process.stdout.write(html());
  else {const b=footprint();console.log(JSON.stringify({data:"synthetic only",trades:b.trades,buy:b.buy,sell:b.sell,delta:b.delta,levels:b.cells.map(c=>({price:c.price,buy:c.buy,sell:c.sell}))},null,2));}
}
