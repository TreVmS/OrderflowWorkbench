import {describe,expect,it} from "vitest";
import {isProbability,seasonEvidence,seasonEvidenceLabel,seasonNumber} from "./seasonalityEvidence";

const untested={n:10,low:0,high:0,p:null,q:null,significant:false};

describe("Seasonality view evidence",()=>{
  it("keeps missing values distinct from observed zero, zero-width interval and zero base probability",()=>{
    expect(seasonEvidence(untested,null)).toEqual({estimate:null,interval:null,q:null,state:"no-estimate",n:10});
    const observed=seasonEvidence(untested,-0);
    expect(observed).toEqual({estimate:0,interval:[0,0],q:null,state:"not-tested",n:10});
    expect(seasonNumber(observed.estimate,"%",1,true)).toBe("0.0%");
    expect(seasonNumber(null,"%")).toBe("—");
    expect(isProbability(0)).toBe(true);expect(isProbability(null)).toBe(false);
  });
  it("names untested, tested nonpassing and passed effects without redoing FDR",()=>{
    expect(seasonEvidence(untested,1).state).toBe("not-tested");
    expect(seasonEvidence({...untested,p:.4,q:.8},1).state).toBe("not-passed");
    expect(seasonEvidence({...untested,p:.005,q:.015,significant:true},-1).state).toBe("passed");
    expect(seasonEvidence({...untested,significant:true},-1).state).toBe("not-tested");
    expect(seasonEvidenceLabel("not-passed")).toBe("Tested · did not pass FDR");
  });
  it("does not display absent, nonfinite or inverted interval bounds as [0,0]",()=>{
    expect(seasonEvidence({...untested,low:null},.9).interval).toBeNull();
    expect(seasonEvidence({...untested,high:NaN},.9).interval).toBeNull();
    expect(seasonEvidence({...untested,low:2,high:-1},.9).interval).toBeNull();
    expect(seasonEvidence({...untested,p:.04,q:NaN},.9).state).toBe("not-tested");
  });
});
