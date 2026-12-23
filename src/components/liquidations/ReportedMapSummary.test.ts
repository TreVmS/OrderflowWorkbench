import {createElement as h} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {summarizePrints,type Print} from "@/lib/liquidations/prints";
import {ReportedMapSummary} from "./ReportedMapSummary";

const priceBin:Print={timestamp:2000,price:110.5,notional:500,side:"long",exchange:""};
const report:Print={...priceBin,reportedPrice:112,price:111.75,exchange:"bybit"};
const render=(kind:"reports"|"cells",p:Print[],ru=false)=>renderToStaticMarkup(h(ReportedMapSummary,{
  kind,range:"24h",summary:summarizePrints(p),ru,focusPrice:()=>{},
}));

describe("Liquidation Map's individual vs aggregate display",()=>{
 it("a legacy cell has a total, not a purported exchange execution or individual count",()=>{
  const text=render("cells",[priceBin]);
  expect(text).toContain("Aggregated liquidation cells");
  expect(text).toContain("Nonempty cells ·");
  expect(text).toContain("The number of individual liquidations is unknown.");
  expect(text).toContain("Price cell midpoint");
  expect(text).toContain("≈ 110.5");
  expect(text).not.toContain("Size uses reported price");
  expect(render("cells",[priceBin],true)).toContain("Число отдельных ликвидаций неизвестно.");
 });
 it("continues to show a confirmed report's actual price separately from its marker",()=>{
  const text=render("reports",[report]);
  expect(text).toContain("Reported liquidations");expect(text).toContain("Size uses reported price");
  expect(text).toContain("bybit · long");expect(text).toMatch(/>112<\/small>/);
  expect(text).not.toContain("Price cell midpoint");expect(text).not.toContain("≈ 111.75");
 });
 it("distinguishes no nonempty legacy cells from a response listing no individual reports",()=>{
  expect(render("cells",[])).toContain("The number of individual liquidations is unknown.");
  expect(render("reports",[])).toContain("With price reference");
  expect(render("reports",[])).not.toContain("Nonempty cells");expect(render("cells",[])).not.toContain("With price reference");
 });
});
