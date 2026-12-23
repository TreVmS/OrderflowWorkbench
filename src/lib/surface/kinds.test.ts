import { describe, expect, it } from "vitest";
import { binField } from "./kinds";

describe("binField", () => {
  it("spreads prices across the width instead of one column", () => {
    const samples = [];
    for (let t = 0; t < 6; t++) {
      for (let p = 0; p < 6; p++) {
        samples.push({ x: 100 + p, y: 1_000 + t * 60_000, z: p === 3 ? 10 : 1 });
      }
    }
    const field = binField(samples, 12, 8, (v) => v.toFixed(0), (v) => String(v));
    expect(field).not.toBeNull();
    const row = field!.z[field!.z.length - 1];
    const used = row.filter((v) => v > 0).length;
    expect(used).toBeGreaterThan(3);
    const peak = row.indexOf(Math.max(...row));
    expect(peak).toBeGreaterThan(2);
    expect(peak).toBeLessThan(row.length - 2);
  });
});
