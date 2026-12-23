// Type-only shapes used by offline visualizations. No service code is included.
export type RawLiquidationRow = {
    ts: string;
    price: number;
    quantity: number;
    side: string;
    position_side?: string;
    exchange: string;
};
export type LiquidationPageResult = {
    data: RawLiquidationRow[];
    meta: {
        since: string;
        until: string;
        complete: boolean;
        pages: number;
    };
};
