/**
 * Live Hawkes intensity for the footprint flow panel. Parameters come from
 * GET /labs/hawkes (fitted on the latest trades); the decayed-mark state is
 * rebuilt here from the workspace's own tape and continued trade by trade.
 *   λ_i(t) = μ_i·level + Σ_jk α_ijk · R_jk(t),  R_jk = Σ_{t_e<t, side j} m_e·exp(−β_k (t − t_e))
 */
export type HawkesParams = {
  mu: number[];
  alpha: number[][][];
  beta: number[];
  level_now: number;
  mu_now: number[];
  rate: number[];
  mark: { kappa: number; cap: number };
};

export type FlowTrade = { ts: number; qty: number; side: 1 | -1 };

export type FlowPoint = { t: number; buy: number; sell: number };

const SIDES = 2;

export function branchingOf(p: Pick<HawkesParams, "alpha" | "beta">): number {
  const n = [0, 1].map((i) => [0, 1].map((j) => p.alpha[i][j].reduce((s, a, k) => s + a / p.beta[k], 0)));
  const tr = n[0][0] + n[1][1];
  const det = n[0][0] * n[1][1] - n[0][1] * n[1][0];
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  return Math.max(Math.abs(tr / 2 + disc), Math.abs(tr / 2 - disc));
}

export class HawkesTracker {
  private readonly K: number;
  private readonly R: number[][];
  private last = -Infinity;
  private medianQty = 1;
  private markNorm = 1;

  constructor(private readonly params: HawkesParams, qtySample: number[] = []) {
    this.K = params.beta.length;
    this.R = Array.from({ length: SIDES }, () => new Array(this.K).fill(0));
    this.calibrate(qtySample);
  }

  /** Marks are size relative to the sample median, as in the fit, so venue size units do not matter. */
  private calibrate(sample: number[]) {
    const q = sample.filter((v) => v > 0).sort((a, b) => a - b);
    if (!q.length) return;
    this.medianQty = q[q.length >> 1];
    const { kappa, cap } = this.params.mark;
    let sum = 0;
    for (const v of q) sum += Math.min(v / this.medianQty, cap) ** kappa;
    this.markNorm = sum / q.length || 1;
  }

  private mark(qty: number): number {
    const { kappa, cap } = this.params.mark;
    return Math.min(qty / this.medianQty, cap) ** kappa / this.markNorm;
  }

  /** Trades must arrive in time order; equal or earlier stamps are nudged forward by a microsecond. */
  push(trade: FlowTrade) {
    let ts = trade.ts;
    if (ts <= this.last) ts = this.last + 0.001;
    this.advance(ts);
    const j = trade.side === 1 ? 0 : 1;
    const m = this.mark(trade.qty);
    for (let k = 0; k < this.K; k++) this.R[j][k] += m;
  }

  private advance(ts: number) {
    if (Number.isFinite(this.last)) {
      const dt = (ts - this.last) / 1000;
      for (let k = 0; k < this.K; k++) {
        const f = Math.exp(-this.params.beta[k] * dt);
        for (let j = 0; j < SIDES; j++) this.R[j][k] *= f;
      }
    }
    this.last = ts;
  }

  /** Intensity per second of buys and sells at `ts` ≥ the last trade, without changing state. */
  at(ts: number): [number, number] {
    const dt = Number.isFinite(this.last) ? Math.max(0, (ts - this.last) / 1000) : 0;
    const out: [number, number] = [0, 0];
    for (let i = 0; i < SIDES; i++) {
      let lam = this.params.mu[i] * this.params.level_now;
      for (let j = 0; j < SIDES; j++) {
        for (let k = 0; k < this.K; k++) lam += this.params.alpha[i][j][k] * this.R[j][k] * Math.exp(-this.params.beta[k] * dt);
      }
      out[i] = lam;
    }
    return out;
  }

  /** λ over μ per side; μ is the fitted baseline at the current intraday level. */
  ratio(ts: number): [number, number] {
    const [b, s] = this.at(ts);
    return [b / Math.max(this.params.mu_now[0], 1e-12), s / Math.max(this.params.mu_now[1], 1e-12)];
  }
}

/**
 * Replays the tape and samples the intensity on a regular grid ending at `now`.
 * The result is what the panel draws; the tracker is returned so the caller can keep feeding it.
 */
export function replayIntensity(params: HawkesParams, trades: FlowTrade[], now: number, spanMs = 120_000, points = 60) {
  const ordered = [...trades].sort((a, b) => a.ts - b.ts);
  const tracker = new HawkesTracker(params, ordered.map((t) => t.qty));
  const series: FlowPoint[] = [];
  const start = now - spanMs;
  const step = spanMs / (points - 1);
  let next = 0;
  for (const trade of ordered) {
    while (next < points && start + next * step < trade.ts) {
      if (start + next * step >= (ordered[0]?.ts ?? Infinity)) {
        const [buy, sell] = tracker.at(start + next * step);
        series.push({ t: start + next * step, buy, sell });
      }
      next++;
    }
    tracker.push(trade);
  }
  while (next < points) {
    const t = start + next * step;
    if (t >= (ordered[0]?.ts ?? Infinity)) {
      const [buy, sell] = tracker.at(t);
      series.push({ t, buy, sell });
    }
    next++;
  }
  return { tracker, series };
}

export type SpikeLevel = "calm" | "elevated" | "spike";

export function spikeLevel(ratio: number, spikeAt = 3, elevatedAt = 1.8): SpikeLevel {
  return ratio >= spikeAt ? "spike" : ratio >= elevatedAt ? "elevated" : "calm";
}
