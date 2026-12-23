/** A deterministic teaching example. Every timestamp and price is generated here. */
export const HOUR = 3_600_000, STEP = 300_000;
export const hour = Date.UTC(2025, 0, 15, 12), now = hour + 40 * 60_000;
export const stamp = (t: number) => new Date(t).toISOString();
export function bar(opening: number, frame: "1h" | "5m", close: number) {
  return {ts: stamp(opening), timeframe: frame, n_base_bars: frame === "1h" ? 12 : 1, close, high: 120, low: 80};
}
export function generate() {
  const full = Array.from({length: 25}, (_, i) => {
    const end = hour - (24 - i) * HOUR;
    return bar(end - HOUR, "1h", end === hour ? 115 : end === hour - 4 * HOUR ? 105 : 100);
  });
  const fine = Array.from({length: 16}, (_, i) => {
    const end = now - (15 - i) * STEP;
    return bar(end - STEP, "5m", end === now ? 112 : end === now - HOUR ? 115 : 100);
  });
  return {ohlcv: [...full, bar(hour,"1h",410)], ohlcv5m: [...fine,bar(now,"5m",900)]};
}
