// Type-only shapes used by offline visualizations. No service code is included.
export type MetricLayoutMode = "stacked" | "grid" | "float" | "overlay";
export type LineStyle = "solid" | "dashed" | "dotted";
export interface MetricInstance {
    id: string;
    metricId: string;
    pipelineTimeframe: string;
    visible: boolean;
    layout: MetricLayoutMode;
    kind?: "line" | "histogram" | "area";
    color?: string;
    lineWidth?: number;
    lineStyle?: LineStyle;
    opacity?: number;
    levels?: number[];
    levelFill?: boolean;
    source?: "catalog" | "custom";
    params?: Record<string, number>;
    x?: number;
    y?: number;
    w?: number;
    h?: number;
}
