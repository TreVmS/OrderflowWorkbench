import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {ObservedVolatilityWindows,VolatilityUnitNote} from "./VolatilityEvidence";
import type {VolatilityResult} from "@/lib/labs/types";

type Windows=Pick<VolatilityResult["horizons"][number],"horizon"|"realized_trailing">[];
const draw=(windows:Windows)=>renderToStaticMarkup(createElement(ObservedVolatilityWindows,{windows,ru:false}));
describe("volatility display units",()=>{
 it("shows two magnitudes for the same proven source observation",()=>{
   const page=draw([{horizon:"1h",realized_trailing:{horizon_pct:.5,annualized_pct:46.80}}]);
   expect(page).toContain("Over window");expect(page).toContain("Annualised");
   expect(page).toContain("0.50%");expect(page).toContain("46.80%");
   expect(page).toMatch(/data-observed-window="4h".*?<dd>—<\/dd>/);
 });
 it("keeps measured zero, missing, invalid and conflicting duplicate rows distinct",()=>{
   const page=draw([{horizon:"1h",realized_trailing:{horizon_pct:0,annualized_pct:0}},
    {horizon:"4h",realized_trailing:{horizon_pct:NaN,annualized_pct:-1}},
    {horizon:"24h",realized_trailing:{horizon_pct:1,annualized_pct:19}},
    {horizon:"24h",realized_trailing:{horizon_pct:2,annualized_pct:38}}]);
   expect((page.match(/0\.00%/g)??[])).toHaveLength(2);
   expect((page.match(/<dd>—<\/dd>/g)??[])).toHaveLength(4);
   expect(page).not.toMatch(/NaN|19\.00%|38\.00%/);
   expect(draw([])).toContain("No reported observations");
 });
 it("does not claim that a forecast price move for one hour is annualised",()=>{
   const copy=renderToStaticMarkup(createElement(VolatilityUnitNote,{ru:false}));
   expect(copy).toContain("Expected moves are for their own horizon");
   expect(copy).toContain("percentage points");
   expect(copy).not.toMatch(/All values annualised/);
 });
});
