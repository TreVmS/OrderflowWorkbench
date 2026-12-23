import {describe,expect,it} from "vitest";
import {optionRequestProblem} from "./requestState";
describe("safe option error labels",()=>{
 it("keeps permissions and rate limiting distinct from network failure in both languages",()=>{
  expect(optionRequestProblem(401)).toMatch(/Sign in.*401/);expect(optionRequestProblem(403,true)).toMatch(/нет доступа.*403/);
  expect(optionRequestProblem(429)).toMatch(/rate-limited.*429/);expect(optionRequestProblem(504,true)).toMatch(/вовремя.*504/);
  expect(optionRequestProblem(502)).toMatch(/data source.*502/);expect(optionRequestProblem(null)).not.toContain("HTTP");
 });
});
