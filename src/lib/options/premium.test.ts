import {describe,it,expect} from "vitest";
import {optionPremiumBase} from "./premium";
import {decodeTrades} from "./analytics";
describe("option settlement units",()=>{
 it("preserves BTC coin prices and normalizes USDC prices without contract multiplication",()=>{
  expect(optionPremiumBase(.01,100000,"BTC-30OCT26-100000-C","BTC")).toBe(.01);
  const price=optionPremiumBase(2,150,"SOL_USDC-30OCT26-150-C","USDC")!;
  const [trade]=decodeTrades([["sol",Date.UTC(2026,9,2),"SOL_USDC-30OCT26-150-C",150,1,1,10,price,50,150,0]]);
  expect(trade.premium).toBeCloseTo(20,8);
 });
 it("refuses a USDC conversion without an underlying reference price",()=>expect(optionPremiumBase(2,0,"SOL_USDC-30OCT26-150-C","USDC")).toBeNull());
});
