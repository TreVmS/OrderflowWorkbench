import type { ModelValidity } from "@/lib/labs/types";

const PUBLIC_STATISTICS = ["model_version", "period_start", "period_end", "instruments_available", "instruments_checked", "events", "baseline_events", "conditional_rate", "baseline_rate", "difference_pp", "difference_interval", "confidence_level", "independent_blocks", "multiple_testing_adjusted"] as const;
export function publicStatisticsTable(validity: ModelValidity | undefined) {
  const rows=PUBLIC_STATISTICS.flatMap(key=>{
    const value=validity?.report?.[key];
    if(value==null)return [];
    if(typeof value==="string" && !(key==="model_version" ? /^\d+\.\d+(?:\.\d+)?$/.test(value) : ["period_start","period_end"].includes(key) && Number.isFinite(Date.parse(value))))return [];
    if(typeof value==="number"&&!Number.isFinite(value))return [];
    if(Array.isArray(value)&&!(key==="difference_interval"&&value.length===2&&value.every(Number.isFinite)))return [];
    return [`| ${key} | ${Array.isArray(value)?value.join(" – "):String(value)} |`];
  });
  return rows.length?`| Measure | Value |\n|---|---|\n${rows.join("\n")}`:"No completed periodic validation is available.";
}

export function periodicModelReport(name:string,version:string,validity:ModelValidity|undefined) {
  const purpose=name==="Monte Carlo"?"Price-path scenarios from filtered historical simulation, with touch probabilities. Calibration compares forecasts saved before their outcomes with what happened.":name==="Liquidation Map"?"Estimated exposure by price, kept separate from observed liquidation events. Reach scenarios are not liquidation probabilities.":"Labs model output.";
  return `# Workbench Labs · ${name}\n\nProduct version: ${version}\nModel purpose: ${purpose}\nEvidence status: ${validity?.status??"research"}\nLast review: ${validity?.checked_at??"not yet completed"}\nNext review: ${validity?.next_due??"unavailable"}\n\n## Periodic statistics\n\n${publicStatisticsTable(validity)}\n\nFreshness of inputs and statistical validity are separate. Insufficient evidence is not a confirmed advantage. This model is not a calibrated probability or trading recommendation. Reports contain aggregate statistics only; private parameters, customer records and infrastructure details are excluded.\n`;
}

