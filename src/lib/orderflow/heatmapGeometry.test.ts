import { describe, expect, it } from "vitest";
import { heatmapPriceGeometry, heatmapSampleBounds, heatmapTimeGeometry, readHeatmapCell } from "./heatmapGeometry";
import type { WireBook } from "./wire";

const c = (newest: number, qty = 3) => ({
  oldest: newest, newest, ranges: [[9990, 10010]] as const, bins: new Map([[9996, qty]]),
});

describe("sampled Heatmap pixel geometry", () => {
  it("never backfills earlier pixels with a snapshot from later in that second", () => {
    const chart = heatmapTimeGeometry(0, 120_000, 600);
    const cols = [c(10_400, 7), c(35_000, 9)];
    expect(chart.strip(cols[0].newest, cols[1].newest)).toEqual([52, 175]);
    expect(chart.observedAt(cols, 51.9)).toBeNull();
    expect(chart.observedAt(cols, 52)).toBe(cols[0]);
    expect(chart.observedAt(cols, 174.88)).toBe(cols[0]);
    expect(chart.observedAt(cols, 175)).toBe(cols[1]);
  });
  it("uses a rounded up first pixel, even when two compressed snapshots share it", () => {
    const chart = heatmapTimeGeometry(0, 120_000, 40);
    const cols = [c(100), c(700), c(6500)];
    expect(chart.strip(100, 700)).toBeNull();
    expect(chart.strip(700, 6500)).toEqual([1, 3]);
    expect(chart.observedAt(cols, -1)).toBeNull();
    expect(chart.observedAt(cols, .90)).toBeNull();
    expect(chart.observedAt(cols, 1)).toBe(cols[1]);
    expect(chart.observedAt(cols, 39)).toBeNull();
    expect(chart.observedAt(cols, 40)).toBeNull();
  });
  it("ends carry at 40 seconds and ends the most recent sample after one second", () => {
    const chart = heatmapTimeGeometry(0, 60_000, 600);
    const cols = [c(1000), c(55_000)];
    expect(chart.strip(1000, 55_000)).toEqual([10, 410]);
    expect(chart.observedAt(cols, 409.9)).toBe(cols[0]);
    expect(chart.observedAt(cols, 410)).toBeNull();
    expect(chart.observedAt(cols, 549)).toBeNull();
    expect(chart.observedAt(cols, 550)).toBe(cols[1]);
    expect(chart.strip(55_000)).toEqual([550, 560]);
    expect(chart.observedAt(cols, 560)).toBeNull();
  });
  it("clips a carried piece from before the viewport and excludes samples after its end", () => {
    const from = Date.UTC(2026, 11, 20);
    const chart = heatmapTimeGeometry(from, 2000, 100);
    const cols = [c(from - 500), c(from + 1000), c(from + 2200)];
    expect(chart.strip(cols[0].newest, cols[1].newest)).toEqual([0, 50]);
    expect(chart.strip(cols[2].newest)).toBeNull();
    expect(chart.observedAt(cols, 1)).toBe(cols[0]);
    expect(chart.observedAt(cols, 50)).toBe(cols[1]);
    expect(chart.observedAt(cols, 100)).toBeNull();
  });
  it.each([0.5, 0.77, 6, 12.1, 96])("maps the mouse to the exact drawn price row at %f px/bin", (rh) => {
    const height = 203;
    const chart = heatmapPriceGeometry(100.0038, 0.01, rh, height);
    for (let y = 0; y < height; y++) {
      const bin = chart.binAt(y + .3);
      const strip = chart.strip(bin);
      expect(strip && strip[0] <= y && y < strip[1]).toBe(true);
      for (const adjacent of [bin - 1, bin + 1]) {
        const alt = chart.strip(adjacent);
        expect(!alt || y < alt[0] || y >= alt[1]).toBe(true);
      }
    }
  });
});

describe("sampled Heatmap interpretation", () => {
  it("keeps observed positive size with its true timestamp; does not call the market empty", () => {
    expect(readHeatmapCell(c(17_345, 7), 9996)).toEqual({kind:"quantity",qty:7,from:17_345,to:17_345});
    expect(readHeatmapCell(c(17_345, 7), 9997)).toEqual({kind:"unprinted",from:17_345,to:17_345});
    expect(readHeatmapCell(c(17_345, 7), 9980)).toEqual({kind:"outside",from:17_345,to:17_345});
  });
  it("does not treat gaps between separate sampled venue ranges as known empty", () => {
    const sample = {newest:41_400,oldest:40_700,bins:new Map([[9996,7],[10031,12]]),ranges:[[9994,9998],[10030,10040]] as const};
    expect(readHeatmapCell(sample,10000)).toEqual({kind:"outside",from:40_700,to:41_400});
    expect(readHeatmapCell(sample,10031)).toEqual({kind:"quantity",qty:12,from:40_700,to:41_400});
  });
  it("lets missing/resync override a carried quantity", () => {
    expect(readHeatmapCell(null, 9996)).toEqual({kind:"no_sample"});
    expect(readHeatmapCell(c(17_345,7),9996,"no_samples")).toEqual({kind:"no_sample"});
    expect(readHeatmapCell(c(17_345,7),9996,"resync")).toEqual({kind:"resync"});
  });
  it("derives each venue's bounds from only the price rows provided, also for one-sided books", () => {
    const frame: WireBook = { ts: 17_345, venue: 0, bids: [[99.96,7],[99.88,2]], asks: [[100.04,4],[100.12,1]] };
    expect(heatmapSampleBounds(frame,.01)).toEqual([9988,10012]);
    expect(heatmapSampleBounds({...frame,asks:[]},.01)).toEqual([9988,9996]);
    expect(heatmapSampleBounds({...frame,bids:[]},.01)).toEqual([10004,10012]);
    expect(heatmapSampleBounds({...frame,bids:[],asks:[]},.01)).toBeNull();
  });
});
