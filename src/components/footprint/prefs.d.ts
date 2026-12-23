// Type-only shapes used by offline visualizations. No service code is included.
export type CellMode = "bidask" | "delta" | "volume" | "profile";
export type FootprintOverlays = {
    imbalances: boolean;
    stacked: boolean;
    poc: boolean;
    valueArea: boolean;
    nakedPoc: boolean;
    absorption: boolean;
    unfinished: boolean;
    bigTrades: boolean;
    liquidations: boolean;
    stats: boolean;
    cvd: boolean;
};
export type FootprintPrefs = {
    tfMinutes: number;
    rowMult: number;
    rowAuto: boolean;
    cellMode: CellMode;
    overlays: FootprintOverlays;
    imbalanceRatio: number;
    stackedMin: number;
    imbalanceMinQty: number;
    bigTradeQty: number;
    valueAreaPct: number;
    absorptionMult: number;
    unfinishedMinShare: number;
};
