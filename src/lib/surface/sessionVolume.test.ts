import { expect, it } from "vitest";
import { sessionVolume } from "./sessionVolume";

it("sums only observed prints, keeps gaps, and discards prints outside the last minute", () => {
  const tape = [0, 60_000, 60_400, 62_000].map((ts,id) => ({
    ts, id, price: id === 3 ? 100.2 : 100, qty: id + 1, big:false, venue:0, side:1 as const,
  }));
  expect(sessionVolume(tape.slice(1,3), .1)).toBeNull();
  const grid = sessionVolume(tape,.1)!;
  expect(grid.z).toEqual([[5,0,0],[null,null,null],[0,0,4]]);
  expect(grid.xLabels).toEqual(["100","100.1","100.2"]);
});
