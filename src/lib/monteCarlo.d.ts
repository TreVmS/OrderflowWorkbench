// Type-only shapes used by offline visualizations. No service code is included.
export type MarketStatePoint = {
    ts: string;
    open: number;
    high: number;
    low: number;
    close: number;
    metrics: Record<string, number>;
};
export type MonteCarloDataset = {
    symbol: string;
    timeframe: string;
    points: MarketStatePoint[];
    source: "Feed API";
};
export type PathBands = {
    p05: number[];
    p25: number[];
    p50: number[];
    p75: number[];
    p95: number[];
};
export type MonteCarloResult = {
    bootstrapMethod?: "iid" | "moving-block" | "state-analog-hourly";
    effectiveBlockSize?: number;
    validity?: import("@/lib/labs/types").ModelValidity;
    model: "classic" | "state-conditioned" | "fhs" | "analog";
    version?: string;
    start?: number;
    asOf?: number;
    horizonVolPct?: number;
    fhs?: import("@/lib/labs/types").FhsSummary;
    touch?: {
        sigma: number;
        price: number;
        touch: number;
        close_beyond: number;
    }[];
    levels?: {
        price: number;
        touch: number;
        close_beyond: number;
    }[];
    extremes?: {
        maxRunUp: {
            p50: number;
            p90: number;
            p99: number;
        };
        maxDrawdown: {
            p50: number;
            p90: number;
            p99: number;
        };
    };
    history?: {
        ts: number;
        open: number;
        high: number;
        low: number;
        close: number;
    }[];
    input?: import("@/lib/labs/types").LabsInput;
    quota?: import("@/lib/labs/types").LabsQuota;
    paths: number[][];
    bands: PathBands;
    terminal: {
        mean: number;
        p05: number;
        p25: number;
        p50: number;
        p75: number;
        p95: number;
    };
    probabilityAboveStart: number;
    probabilityBelowStart: number;
    expectedReturnPct: number;
    terminalValues: number[];
    distribution: {
        std: number;
        robustSigma?: number;
        skewness: number;
        kurtosis: number;
        var95: number;
        cvar95: number;
    };
    terminalMetricQuantiles?: Record<string, {
        p05: number;
        p50: number;
        p95: number;
    }>;
    jointPositiveProbability?: number;
    neighbours?: number;
    requestedSimulations: number;
    particleBudget: number;
    effectiveHorizon: number;
    stoppedEarly: boolean;
    stopReason?: "unsupported-transition";
    minimumSupportProbability?: number;
    direction?: McDirection;
    analog?: McAnalog;
    liquidations?: McLiquidations;
};
export type McDirection = {
    expectedLogReturn: number;
    medianLogReturn: number;
    probabilityUp: number;
    probabilityDown: number;
};
export type McAnalogTest = {
    n: number;
    crps_ratio: number;
    crps_ci90?: [
        number,
        number
    ];
    cov90?: number;
    cov90_base?: number;
    brier_up?: number;
    brier_up_half?: number;
    ic_mean?: number;
};
export type McAnalog = {
    config: string;
    features: string[];
    neighbours: number;
    library: number;
    libraryFrom: number;
    libraryTo: number;
    state?: {
        vol_z: number | null;
        oi_1h: number | null;
        oi_24h: number | null;
        funding: number | null;
    };
    test?: Record<string, McAnalogTest>;
};
type Q3 = {
    p05: number;
    p50: number;
    p95: number;
};
export type McLiquidations = {
    available: false;
    reason?: string;
} | {
    available: true;
    forecastNextHourUsd: number;
    longNear2pctUsd: number;
    shortNear2pctUsd: number;
    last1hUsd: number;
    last24hUsd: number;
    kappa: number;
    realisationRatio: number;
    mapTs: string;
    meanPrintUsd: number;
    model: string;
    horizonHours: number;
    backgroundUsd: number;
    mapLongUsd: Q3;
    mapShortUsd: Q3;
    totalUsd: Q3 & {
        mean: number;
    };
    events: Q3 & {
        mean: number;
    };
    longShare: number;
    pLongCascade: number;
    pShortCascade: number;
};
