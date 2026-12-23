"use client";
import type { ModelValidity } from "@/lib/labs/types";
import { periodicModelReport } from "@/lib/modelReport";
import { DataStatus, type DataState } from "@/components/ui/kit";
import ModelReportButton from "./ModelReportButton";
import { reviewLabel } from "@/lib/reviewLabel";

/** Review status of a model in one of three states, with the last and next check on hover. */
const STATE: Record<string, DataState> = { supported: "ready", review_due: "stale", unsupported: "stale", weakened: "stale", review_unavailable: "stale" };

export default function ModelReviewBar({model,version,validity,inline=false}:{model:string;version:string;validity:ModelValidity|undefined;inline?:boolean}) {
  const status = validity?.status ?? "research";
  const checked = validity?.checked_at?.slice(0, 10);
  const next = validity?.next_due?.slice(0, 10);
  const title = `Out-of-sample review: ${reviewLabel(status, false)}. Last check ${checked ?? "not yet"}; next ${next ?? "not scheduled"}.`;
  return (
    <div className={`flex shrink-0 flex-wrap items-center gap-3 text-ui-xs text-neon-pewter ${inline ? "" : "border-b border-white/[0.06] px-3 py-1.5"}`}>
      <DataStatus state={STATE[status] ?? "partial"} label={`Review: ${reviewLabel(status, false)}${checked ? ` · checked ${checked}` : ""}`} title={title} />
      <ModelReportButton report={periodicModelReport(model,version,validity)} filename={`Workbench-Labs-${model.replaceAll(" ","-")}-review.md`} className={`${inline ? "" : "ml-auto "}text-accent hover:underline`}/>
    </div>
  );
}
