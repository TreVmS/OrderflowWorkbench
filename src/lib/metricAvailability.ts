import type { ModelAvailability } from "@/lib/api/types";
import { resolvePipelineTimeframe } from "@/lib/timeframeResolve";

/** Pipeline TFs where metric data may exist (same as model_timeframes for now). */
export function availablePipelineTimeframes(
  availability: ModelAvailability | undefined,
  fallback: string[] = ["5m", "4h", "1d"],
): string[] {
  const tfs = availability?.model_timeframes ?? [];
  return tfs.length > 0 ? tfs : fallback;
}

export function pickDefaultPipelineTimeframe(
  availability: ModelAvailability | undefined,
  chartTimeframe: string,
): string {
  const tfs = availablePipelineTimeframes(availability);
  return resolvePipelineTimeframe(chartTimeframe, tfs).pipelineTf;
}
