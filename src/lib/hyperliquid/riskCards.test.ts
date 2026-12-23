import {createElement as h} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe, expect, it} from "vitest";
import {ExposureCard, LiquidationReportsCard} from "@/components/hyperliquid/WhaleRiskCards";
import {confirmed, risk} from "./coverage";
import type {HlLiquidation,HlPositioning,HlTopPosition} from "./types";
const now = Date.parse("2026-12-21T13:23:09Z");
const address=(n:number)=>"0x"+(1000+n).toString(16).padStart(40,"0");
const position=(n:number, side:"long"|"short",liq:number|null)=>({address:address(n),side,size:2,notional:200,liquidation_px:liq}) as HlTopPosition;
function scene(){
  const p = Array.from({length:48},(_,i)=>position(i,i<21?"long":"short",i<9?80:i<21?null:121));
  return {coin:"BTC",as_of:new Date(now).toISOString(),latest:{coin:"BTC",mark_px:100,long_accounts:21,short_accounts:27},
    source:{round_seconds:300,coverage:"tracked_addresses",accounts_polled:300,accounts_tracked:300},top_positions:p} as HlPositioning;
}
const card=(d:HlPositioning|undefined,s:"long"|"short",t=now,ru=false)=>renderToStaticMarkup(h(ExposureCard,{side:s,data:risk(d,"BTC",t,s),ru}));
const fill=(t:number)=>({coin:"BTC",address:address(0),notional:200,size:2,px:100,ts:t/1000,position_side:"long"}) as HlLiquidation;
const tape=(items:HlLiquidation[]|undefined)=>renderToStaticMarkup(h(LiquidationReportsCard,{data:confirmed(items,"BTC",now),ru:false}));

describe("Whales risk and confirmed fills cards",()=>{
  it("explains the screenshot’s 9/21 subset vs fully observed 27/27 zero without pretending the subset is a total",()=>{
    const d=scene(), long=card(d,"long"), short=card(d,"short");
    expect(long).toContain("None in priced sample");expect(long).toContain("9/21");expect(long).not.toContain("$0");expect(long).toContain("20% · 80");
    expect(short).toContain("None within 3%");expect(short).toContain("27/27");expect(short).toContain("$0");expect(short).toContain("21% · 121");
  });
  it("labels the lower bound (and a valid nearest level) when a partially priced sample contains actual exposure",()=>{
    const d=scene();d.top_positions[1]=position(1,"long",97);
    const long=card(d,"long");expect(long).toContain("≥ $200");expect(long).toContain("3% · 97");
    expect(card(d,"long",now,true)).toContain("Неполная выборка");
  });
  it("withholds amounts for unavailable/stale marks or an entirely unpriced sample; no false zero",()=>{
    const d=scene();d.top_positions=d.top_positions.map(p=>({...p,liquidation_px:null}));
    expect(card(d,"long")).toContain("No priced positions");
    expect(card(undefined,"long")).toContain("No usable snapshot");
    expect(card(d,"long",now+901000)).toContain("Stale snapshot");
    d.latest!.mark_px=null;expect(card(d,"long")).toContain("Mark unavailable");expect(card(d,"long")).not.toContain("$0");
  });
  it("keeps unavailable, old-only and partial recent event counts separate (exclusive 24h boundary, repeats deduplicated)",()=>{
    expect(tape(undefined)).toContain("Feed unavailable");
    const past=tape([fill(now-86400000)]);expect(past).toContain("No reports in 24h");expect(past).toContain("2026-12-20 13:23 UTC");expect(past).not.toContain("$0");
    const fresh=tape([fill(now),fill(now), fill(now-86400000)]);expect(fresh).toContain("≥ $200");expect(fresh).toContain("Venue total is unknown");
  });
});

describe("distance chart of the actually priced side",()=>{
 it("assigns each valid address once across strict 3/10/25% bands and reconciles notionals",()=>{
  const d=scene();d.latest!.mark_px=100;
  const rows=[position(10,"long",97),position(11,"long",96.999),position(12,"long",90),position(13,"long",75),position(14,"long",65),position(15,"long",null)];
  rows.forEach((v,i)=>{v.size=i+1;v.notional=v.size*100;});
  d.top_positions=[...rows,rows[0],position(80,"short",103)];d.latest!.long_accounts=6;
  const x=risk(d,"BTC",now,"long");expect(x.issue).toBe("partial");expect(x.covered).toBe(5);
  expect(x.bands).toEqual([{id:"to3",count:1,usd:100},{id:"to10",count:2,usd:500},{id:"to25",count:1,usd:400},{id:"over25",count:1,usd:500}]);
  expect(x.wide).toBe(600);expect(x.nearest?.price).toBe(97);
  const html=renderToStaticMarkup(h(ExposureCard,{side:"long",ru:true,data:x}));
  expect(html).toContain("Доля учтённого номинала");expect(html).toContain("5/6");expect(html).toContain('data-band="over25"');
  expect(html).not.toContain(rows[0].address);
 });
 it("does not paint an empty histogram for unknown, stale or absent sources",()=>{
  const d=scene();d.top_positions=d.top_positions.map(v=>({...v,liquidation_px:null}));
  for(const x of [risk(d,"BTC",now,"long"),risk(scene(),"BTC",now+86400000,"long"),risk({...d,top_positions:null} as unknown as HlPositioning,"BTC",now,"long")]){
   expect(x.bands).toBeNull();expect(renderToStaticMarkup(h(ExposureCard,{side:"long",ru:false,data:x}))).not.toContain('data-band=');
  }
 });
});
