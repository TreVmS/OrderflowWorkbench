import { LIVE_DATA_MAX_AGE_MS } from "./liveStatus";
import type { LiveStatus } from "./wire";

export type FeedHealth = {
  state: "connecting" | "live" | "stalled" | "reconnecting";
  ageSeconds: number;
};
export type FeedWatch = {
  startedAt: number;
  lastMessageAt: number | null;
  lastDataAt: number | null;
  upstream: LiveStatus["upstream"] | null;
  transport: "connecting" | "open" | "reconnecting";
};

/** Browser clock keeps aging even when the last server status stops arriving. */
export function orderflowFeedHealth(watch: FeedWatch, now: number): FeedHealth {
  const dataAge = Math.max(0, now - (watch.lastDataAt ?? watch.startedAt));
  const messageAge = Math.max(0, now - (watch.lastMessageAt ?? watch.startedAt));
  const ageSeconds = Math.floor(dataAge / 1000);
  if (watch.transport === "reconnecting" || watch.upstream === "closed" || watch.upstream === "unavailable") {
    return { state: "reconnecting", ageSeconds };
  }
  if (dataAge > LIVE_DATA_MAX_AGE_MS || messageAge > LIVE_DATA_MAX_AGE_MS) {
    return { state: "stalled", ageSeconds };
  }
  if (watch.transport !== "open" || watch.upstream === "connecting" || watch.lastDataAt == null) {
    return { state: "connecting", ageSeconds };
  }
  return { state: "live", ageSeconds };
}
