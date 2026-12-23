import {afterEach,describe,it,expect,vi} from "vitest";
import {readInitialChain} from "./chainBootstrap";
afterEach(()=>vi.useRealTimers());
describe("cold option chain",()=>{
 it("requests only the local snapshot and propagates the actual rejection instead of waiting for a dead WebSocket",async()=>{
  const f=vi.fn(async()=>new Response('{"error":"unavailable"}',{status:503}));
  expect(await readInitialChain("ETH",async r=>r.status,f)).toBe(503);
  expect(f).toHaveBeenCalledWith("/fixtures/options/chain?underlying=ETH&wire=2",expect.objectContaining({cache:"no-store",credentials:"omit",signal:expect.any(AbortSignal)}));
  await expect(readInitialChain("unknown/path",async r=>r.status,f)).rejects.toThrow("Invalid option underlying");
  expect(f).toHaveBeenCalledTimes(1);
 });
 it("keeps the deadline active after headers if the response body stalls",async()=>{
  vi.useFakeTimers();
  const f:typeof fetch=async(_req,init)=>new Response(new ReadableStream<Uint8Array>({start(controller){init?.signal?.addEventListener("abort",()=>controller.error(new Error("Body timeout")));}}));
  const checked=expect(readInitialChain("ETH",r=>r.json(),f,50)).rejects.toThrow("Body timeout");
  await vi.advanceTimersByTimeAsync(51);await checked;
 });
 it("cancels an unanswered initial request at its own bound",async()=>{
  vi.useFakeTimers();
  const f:typeof fetch=async(_req,init)=>new Promise((_res,rej)=>{init?.signal?.addEventListener("abort",()=>rej(new DOMException("Aborted","AbortError")));});
  const checked=expect(readInitialChain("BTC",async r=>r.text(),f,50)).rejects.toThrow("Aborted");
  await vi.advanceTimersByTimeAsync(51);await checked;
 });
});
