import {it,expect} from "vitest";
import {surfaceRoute,optionModes} from "./route";
import {SURFACE_KINDS} from "./kinds";
it("keeps options and all seven non-option fields in disjoint sections",()=>{
 const general=SURFACE_KINDS.filter(m=>!optionModes.some(k=>k===m.id)).map(m=>m.id);
 expect(general.sort()).toEqual(["basis","book","funding","liquidation","liquidity","oi","volume"]);
 for(const kind of optionModes){
  const r=surfaceRoute("/surface",new URLSearchParams("kind="+kind+"&symbol=ETHUSDT&view=map"));
  expect(r).toMatchObject({redirect:true,nextPath:"/options-surface",kind,symbol:"ETHUSDT",view:"map"});
 }
 for(const kind of general)expect(surfaceRoute("/options-surface",new URLSearchParams("kind="+kind+"&exchange=okx"))).toMatchObject({nextPath:"/surface",venue:"okx",kind});
});
it("distinguishes old implicit IV links from the new Surface entry",()=>{
 expect(surfaceRoute("/surface",new URLSearchParams("symbol=SOLUSDT")).kind).toBe("iv");
 expect(surfaceRoute("/surface",new URLSearchParams()).kind).toBe("liquidity");
 expect(surfaceRoute("/surface",new URLSearchParams("symbol=SOLUSDT&exchange=okx")).nextPath).toBe("/surface");
 expect(surfaceRoute("/options-surface",new URLSearchParams("symbol=%26token%3D1")).symbol).toBe("");
});
