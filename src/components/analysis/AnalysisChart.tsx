"use client";
import NativeChart,{type NativeTrace} from "@/components/chart/NativeChart";
export type Trace=NativeTrace;
export default function AnalysisChart(props:{traces:Trace[];height?:number;threshold?:number|null;markers?:number[];focusAt?:number|null;title?:string;/** "follow" keeps the pane on the time range of the chart above it. */sync?:"follow"}){
 return <div className="min-w-0 overflow-hidden rounded border border-white/[.07] bg-[#070b12]"><NativeChart {...props}/></div>;
}
