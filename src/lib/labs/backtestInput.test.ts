import { describe, expect, it } from "vitest";
import { BACKTEST_MAX_COLUMNS, backtestInputMessage, readBacktestGrid } from "./backtestInput";

describe("Backtest Check input grid", () => {
  it("preserves common separators, signs, zero, order and legitimate outer blank lines", () => {
    expect(readBacktestGrid("\r\n  \r\n +.1,\t 0; -2e-2\r.2\t.01\t-0.1\r\n1e-1 .02   +.3\n\n", false))
      .toEqual({ kind: "valid", sourceRows: 3, observations: 3, columns: [[.1, .2, .1], [0, .01, .02], [-.02, -.1, .3]] });
    expect(readBacktestGrid("\r\n \t", false)).toEqual({ kind: "empty" });
  });

  it("pinpoints short, long, textual and missing period rows without collapsing the timeline", () => {
    expect(readBacktestGrid(".01,.02\n.01\n.02,.04", false)).toEqual({ kind: "error", issue: { kind: "short-row", line: 2, expected: 2, found: 1 } });
    expect(readBacktestGrid(".01\n.01;.02", false)).toEqual({ kind: "error", issue: { kind: "short-row", line: 2, expected: 1, found: 2 } });
    expect(readBacktestGrid("\n.01,.02\nbroken,.02\n.02,.04", false)).toEqual({ kind: "error", issue: { kind: "number", line: 3, column: 1 } });
    expect(readBacktestGrid(".01,.02\n  \n.02,.04", false)).toEqual({ kind: "error", issue: { kind: "empty-line", line: 2 } });
    expect(readBacktestGrid("date,main\n.01,.02", false)).toEqual({ kind: "error", issue: { kind: "number", line: 1, column: 1 } });
  });

  it("preserves the physical column of an explicit empty CSV/TSV cell", () => {
    for (const row of ["1,,3", "1; ;3", "1\t\t3"]) {
      const parsed = readBacktestGrid(`1,2,3\n${row}`, false);
      expect(parsed).toEqual({ kind: "error", issue: { kind: "missing", line: 2, column: 2 } });
    }
    expect(readBacktestGrid("1\t2\n1\t", false)).toEqual({ kind: "error", issue: { kind: "missing", line: 2, column: 2 } });
    expect(readBacktestGrid("1,2\n,2", false)).toEqual({ kind: "error", issue: { kind: "missing", line: 2, column: 1 } });
  });

  it("converts two consecutive columns as one shared grid, rejects zero prices rather than repairing them", () => {
    const r = readBacktestGrid("100,30\n105,30\n90,33", true);
    expect(r).toEqual({ kind: "valid", sourceRows: 3, observations: 2, columns: [[Math.log(1.05), Math.log(90 / 105)], [0, Math.log(1.1)]] });
    const bad = readBacktestGrid("100,30\n0,31\n102,0\n103,33", true);
    expect(bad).toEqual({ kind: "error", issue: { kind: "price", line: 2, column: 1 } });
    if (bad.kind === "error") expect(backtestInputMessage(bad.issue, false)).toMatch(/Line 2, column 1: price or equity/);
    expect(readBacktestGrid("1,2\n1e12,2", true)).toEqual({ kind: "error", issue: { kind: "price-change", line: 2, column: 1 } });
  });

  it("matches server column and return limits without truncation", () => {
    const wide = Array.from({ length: BACKTEST_MAX_COLUMNS }, () => "0").join(",");
    expect(readBacktestGrid(wide, false)).toMatchObject({ kind: "valid", observations: 1 });
    expect(readBacktestGrid(`${wide},0`, false)).toEqual({ kind: "error", issue: { kind: "columns-limit", line: 1 } });
    expect(readBacktestGrid(".1;10\n.2;-10.1", false)).toEqual({ kind: "error", issue: { kind: "return-range", line: 2, column: 2 } });
    expect(readBacktestGrid(".1;0\n.2;1e309", false)).toEqual({ kind: "error", issue: { kind: "number", line: 2, column: 2 } });
  });
});
