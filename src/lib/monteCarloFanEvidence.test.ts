import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import TerminalOutcomeDistribution from "@/components/monteCarlo/TerminalOutcomeDistribution";
import { fanPriceRange, terminalPriceHistogram } from "./monteCarloFanEvidence";

describe("Monte Carlo display coverage", () => {
  it("keeps the normal fan window and gives a flat path a real display span", () => {
    expect(fanPriceRange([80, 120], [90], [110])).toEqual({ min: 77.6, max: 122.4 });
    expect(fanPriceRange([100], [100], [100])).toEqual({ min: 99.5, max: 100.5 });
    expect(fanPriceRange([NaN], [0], [Infinity])).toBeNull();
  });

  it("bins both exact range boundaries and accounts for the two real tails", () => {
    const h = terminalPriceHistogram([1, 10, 15, 20, 200], { min: 10, max: 20 });
    expect(h).toMatchObject({ below: 1, inside: 3, above: 1, usable: 5, unavailable: 0 });
    expect(h.bins.reduce((a, b) => a + b)).toBe(h.inside);
    expect(h.bins[0]).toBe(1);
    expect(h.bins.at(-1)).toBe(1);
  });

  it("does not turn a missing, invalid or zero price into a model outcome", () => {
    const h = terminalPriceHistogram([undefined, null, NaN, Infinity, "15", -1, 0, 15], { min: 10, max: 20 });
    expect(h).toMatchObject({ below: 0, inside: 1, above: 0, usable: 1, unavailable: 7 });
  });

  it("shows separate counts including genuine zero and does not invent an unknown quote", () => {
    const html = renderToStaticMarkup(createElement(TerminalOutcomeDistribution, {
      values: [9, 15, 16], range: { min: 10, max: 20 }, median: 15, symbol: "BTCEUR", ru: false,
    }));
    expect(html).toContain("3 outcomes");
    expect(html).toContain("33.33%");
    expect(html).toContain("66.67%");
    expect(html).toMatch(/Above plot range.*>0<\/span>.*>0%<\/span>/);
    expect(html).not.toContain("USDT");
  });

  it("keeps empty data unavailable and explicitly supports a range containing no returned prices", () => {
    const html = (values: number[]) => renderToStaticMarkup(createElement(TerminalOutcomeDistribution, {
      values, range: { min: 10, max: 20 }, median: 15, symbol: "BTCUSDT", ru: false,
    }));
    expect(html([])).toContain("No usable ending prices were returned.");
    expect(html([])).not.toContain("0%");
    expect(html([5, 25])).toContain("All ending prices are outside the plotted range.");
    expect(html([5, 25])).toContain("2 outcomes · USDT");
  });
});
