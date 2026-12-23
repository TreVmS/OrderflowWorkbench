// Type-only shapes used by offline visualizations. No service code is included.
export type Expression = {
    input: string;
} | {
    number: number;
} | {
    parameter: string;
} | {
    op: string;
    args: Expression[];
};
export type Definition = {
    name: string;
    description: string;
    formula: string;
    inputs: string[];
    parameters: Record<string, number>;
    unit: string;
};
export type Edition = {
    id: string;
    version: number;
    latest: number;
    author: string;
    definition: Definition & {
        tree: Expression;
    };
};
export type SurfaceConfig = Definition & {
    id: string;
    source: "candles" | "options" | "prints";
    symbol: string;
    exchange: string;
    x: string;
    y: string;
    aggregation: "mean" | "sum" | "min" | "max" | "last";
    side: "both" | "call" | "put" | "buy" | "sell";
    limit: number;
    bucket: number;
    minimum: number | null;
    maximum: number | null;
};
