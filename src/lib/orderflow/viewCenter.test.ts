import { describe, expect, it } from "vitest";
import { footprintViewCenter } from "./viewCenter";
describe("history-only chart price gestures", () => {
  it("keeps a historical SOL chart around its displayed price before the first live trade", () => {
    const anchor = footprintViewCenter(null, null, 118.5, 0);
    const dragged = anchor + (3 / 16) * 0.1;
    expect(anchor).toBe(118.5);
    expect(dragged).toBeCloseTo(118.51875);
  });
  it("preserves a manual viewport and rejects invalid live anchors", () => {
    expect(footprintViewCenter(120, 118, 117, 116)).toBe(120);
    expect(footprintViewCenter(null, NaN, 118, 0)).toBe(118);
    expect(footprintViewCenter(0, 0, 118, 0)).toBe(118);
    expect(footprintViewCenter(null, null, undefined, 0)).toBe(0);
  });
});
