import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TailRidge, VarBudgetSummary, VarRiskSummary, VarTermStructure } from "@/components/labs/VarEvidencePanels";
import type { VarHorizon } from "./types";
import { budgetShare, completeVarHistogram, namedVarLevel, varMoney, varPercentagePoints, varProbability } from "./varEvidence";

vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "en" }) }));

const level = (confidence: number, loss: number) => ({ confidence, var: loss * 100, es: (loss + 0.1) * 100,
  var_pct: loss, es_pct: loss + 0.1, intrahorizon_var_pct: loss + 0.2, intrahorizon_var: (loss + 0.2) * 100 });
const hourly: VarHorizon = { horizon: "1h", steps: 12, paths: 10, levels: [level(.99, 1.8), level(.95, 1.2)],
  histogram: { edges_pct: [-2, 0, 3], counts: [3, 7] }, p_loss: .3, expected_pct: .1,
  p_budget_breach_close: 0, p_budget_breach_any_time: .1 };

describe("Value at Risk display evidence", () => {
  it("uses the exact confidence, even if the request or returned order changes", () => {
    expect(namedVarLevel(hourly, .95)?.var_pct).toBe(1.2);
    expect(namedVarLevel(hourly, .99)?.var_pct).toBe(1.8);
    expect(namedVarLevel({ ...hourly, levels: [level(.9, 1), level(.98, 1.5)] }, .99)).toBeUndefined();
    expect(namedVarLevel({ ...hourly, levels: [...hourly.levels, level(.99, 2)] }, .99)).toBeUndefined();
  });

  it("does not renormalize an incomplete or malformed distribution to full coverage", () => {
    expect(completeVarHistogram(hourly)).toEqual({ edges: [-2, 0, 3], counts: [3, 7], paths: 10 });
    expect(completeVarHistogram({ ...hourly, paths: 11 })).toBeNull();
    expect(completeVarHistogram({ ...hourly, histogram: { ...hourly.histogram, counts: [3, 8] } })).toBeNull();
    expect(completeVarHistogram({ ...hourly, histogram: { ...hourly.histogram, edges_pct: [-2, 0, 0] } })).toBeNull();
    expect(completeVarHistogram({ ...hourly, histogram: { ...hourly.histogram, counts: [-1, 11] } })).toBeNull();
  });

  it("keeps a modeled gain negative, real zero a zero, percent inputs and probabilities distinct", () => {
    expect(varMoney(-123.4)).toBe("-$123.40");
    expect(varMoney(0)).toBe("$0.00");
    expect(varMoney(undefined)).toBe("—");
    expect(varPercentagePoints(1.2)).toBe("1.2%");
    expect(varPercentagePoints(-0.2)).toBe("-0.2%");
    expect(varProbability(.012)).toBe("1.2%");
    expect(varProbability(0)).toBe("0%");
    expect(varProbability(-.1)).toBe("—");
    expect(budgetShare(125, 10_000)).toBe(1.25);
    expect(budgetShare(0, 10_000)).toBeNull();
    expect(budgetShare(125, 0)).toBeNull();
  });

  it("omits missing chart levels, without inventing a zero-valued tail, and shows remaining estimates", () => {
    const gap = { ...hourly, levels: [hourly.levels[1]] };
    const chart = renderToStaticMarkup(h(TailRidge, { rows: [gap], budgetPct: null, ru: false }));
    expect(chart).toContain('data-var-marker="var95"');
    expect(chart).not.toContain('data-var-marker="var99"');
    expect(chart).not.toContain('data-var-marker="es99"');
    const term = renderToStaticMarkup(h(VarTermStructure, { rows: [hourly, { ...gap, horizon: "4h", steps: 48 }], ru: false }));
    expect(term).not.toContain('data-var-level="v99" data-var-horizon="4h"');
    const summary = renderToStaticMarkup(h(VarRiskSummary, { rows: [gap], ru: false }));
    expect(summary).toMatch(/VaR 99%.*>—<\/span>/);
    expect(summary).toContain("$120.00");
  });

  it("keeps the submitted budget probability separate and labels a chart cutoff outside the sample", () => {
    const extreme = renderToStaticMarkup(h(TailRidge, { rows: [hourly], budgetPct: 20, ru: false }));
    expect(extreme).toContain("outside the plotted P&amp;L range");
    expect(extreme).not.toContain("data-var-budget-marker");
    const budget = renderToStaticMarkup(h(VarBudgetSummary, { rows: [hourly], budget: 125, share: 1.25, ru: false }));
    expect(budget).toContain("$125.00 · 1.25%");
    expect(budget).toContain("<td>0%</td><td>10%</td>");
  });
});
