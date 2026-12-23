import { describe, expect, it } from "vitest";
import { orderflowFeedHealth, type FeedWatch } from "./feedHealth";
const now = 100_000;
const fresh: FeedWatch = { startedAt: now - 30_000, lastMessageAt: now, lastDataAt: now, upstream: "open", transport: "open" };
describe("browser-side orderflow watchdog", () => {
  it("marks a silently frozen open connection stalled without another server event", () => {
    expect(orderflowFeedHealth(fresh, now).state).toBe("live");
    expect(orderflowFeedHealth(fresh, now + 15_001)).toEqual({ state: "stalled", ageSeconds: 15 });
  });
  it("does not let server heartbeats hide a stalled selected venue", () => {
    expect(orderflowFeedHealth({ ...fresh, lastDataAt: now - 20_000 }, now)).toEqual({ state: "stalled", ageSeconds: 20 });
  });
  it("shows reconnecting as soon as transport or upstream reports loss", () => {
    expect(orderflowFeedHealth({ ...fresh, transport: "reconnecting" }, now).state).toBe("reconnecting");
    expect(orderflowFeedHealth({ ...fresh, upstream: "closed" }, now).state).toBe("reconnecting");
  });
  it("returns to live after data resumes without requiring a page reload", () => {
    const stalled = { ...fresh, lastDataAt: now - 40_000 };
    expect(orderflowFeedHealth(stalled, now).state).toBe("stalled");
    expect(orderflowFeedHealth({ ...stalled, lastMessageAt: now, lastDataAt: now }, now).state).toBe("live");
  });
  it("allows initial loading, but detects a first connection that never delivers data", () => {
    const startup: FeedWatch = { startedAt: now, lastMessageAt: null, lastDataAt: null, upstream: null, transport: "connecting" };
    expect(orderflowFeedHealth(startup, now + 5_000).state).toBe("connecting");
    expect(orderflowFeedHealth(startup, now + 16_000)).toEqual({ state: "stalled", ageSeconds: 16 });
  });
  it("uses elapsed event time instead of assuming a fresh heartbeat means fresh data", () => {
    expect(orderflowFeedHealth({ ...fresh, lastDataAt: now - 60_000 }, now)).toEqual({ state: "stalled", ageSeconds: 60 });
  });
});
