import { describe, expect, it } from "vitest";
import { periodicModelReport } from "./modelReport";

describe("public model reports", () => {
  it("does not trust unknown keys or private strings in permitted fields", () => {
    const report=periodicModelReport("Monte Carlo","0.5",{status:"research",checked_at:null,next_due:null,report:{events:120,period_start:"private-host",conditional_rate:"private formula",model_version:"private-key",secret:"private-key",difference_interval:[-2,3]}});
    expect(report).toContain("120");
    expect(report).toContain("-2 – 3");
    for(const secret of ["private-host","private formula","private-key"])expect(report).not.toContain(secret);
    expect(report).not.toContain("secret");
  });
});
