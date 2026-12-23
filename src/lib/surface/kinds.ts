/** One height field. Rows are Y (time or expiry), columns are X. */

export type SurfaceKind =
  | "liquidity"
  | "book"
  | "volume"
  | "liquidation"
  | "oi"
  | "funding"
  | "basis"
  | "iv"
  | "delta"
  | "gamma";

export const SURFACE_KINDS: { id: SurfaceKind; x: string; y: string; z: string }[] = [
  { id: "iv", x: "Strike", y: "Expiry", z: "IV" },
  { id: "gamma", x: "Strike", y: "Expiry", z: "Gamma" },
  { id: "delta", x: "Strike", y: "Expiry", z: "Delta" },
  { id: "oi", x: "Symbol", y: "Time", z: "Open interest" },
  { id: "liquidity", x: "Price", y: "Time", z: "L2 liquidity" },
  { id: "book", x: "Distance from mid", y: "Time", z: "Book size" },
  { id: "volume", x: "Price", y: "Time", z: "Traded volume" },
  { id: "funding", x: "Symbol", y: "Time", z: "Funding" },
  { id: "basis", x: "Symbol", y: "Time", z: "Basis" },
  { id: "liquidation", x: "Price", y: "Time", z: "Liquidation volume" },
];

export type SurfaceModel = {
  kind: SurfaceKind;
  xTitle: string;
  yTitle: string;
  zTitle: string;
  x: string[];
  y: string[];
  /** z[y][x] */
  z: (number | null)[][];
  note?: string;
};

type Sample = { x: number; y: number; z: number };

function smooth(z: number[][]): number[][] {
  const rows = z.length;
  const cols = z[0]?.length ?? 0;
  if (rows < 3 || cols < 3) return z;
  const out = z.map((row) => row.slice());
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      let s = 0;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          s += z[r + dr][c + dc];
          n++;
        }
      }
      out[r][c] = s / n;
    }
  }
  return out;
}

/** Bin samples into the range they actually occupy, so the sheet is the data, not an empty plane. */
export function binField(
  samples: Sample[],
  xBins: number,
  yBins: number,
  xFmt: (v: number) => string,
  yFmt: (v: number) => string,
): { x: string[]; y: string[]; z: number[][] } | null {
  const pts = samples.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
  if (pts.length < 4) return null;
  let x0 = pts[0].x;
  let x1 = pts[0].x;
  let y0 = pts[0].y;
  let y1 = pts[0].y;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  if (x1 <= x0) x1 = x0 + 1;
  if (y1 <= y0) y1 = y0 + 1;
  const nx = Math.min(384, Math.max(8, Number.isFinite(xBins) ? Math.floor(xBins) : 8));
  const ny = Math.min(384, Math.max(8, Number.isFinite(yBins) ? Math.floor(yBins) : 8));
  const acc = Array.from({ length: ny }, () => new Array<number>(nx).fill(0));
  const cnt = Array.from({ length: ny }, () => new Array<number>(nx).fill(0));
  for (const p of pts) {
    const c = Math.min(nx - 1, Math.max(0, Math.floor(((p.x - x0) / (x1 - x0)) * (nx - 1))));
    const r = Math.min(ny - 1, Math.max(0, Math.floor(((p.y - y0) / (y1 - y0)) * (ny - 1))));
    acc[r][c] += p.z;
    cnt[r][c] += 1;
  }
  const raw = acc.map((row, r) => row.map((v, c) => (cnt[r][c] ? v / cnt[r][c] : Number.NaN)));
  const z = smooth(fillMissing(raw).map((row) => row.map((v) => (Number.isFinite(v) ? v : 0))));
  const x = Array.from({ length: nx }, (_, i) => xFmt(x0 + ((x1 - x0) * i) / (nx - 1)));
  const y = Array.from({ length: ny }, (_, i) => yFmt(y0 + ((y1 - y0) * i) / (ny - 1)));
  return { x, y, z };
}

export function clock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export function priceLabel(v: number): string {
  if (Math.abs(v) >= 1000) return v.toFixed(0);
  if (Math.abs(v) >= 1) return v.toFixed(2);
  return v.toPrecision(3);
}

export function bpLabel(v: number): string {
  return `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;
}

const EXPIRY_MONTH: Record<string, number> = {
  JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
  JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
};

/** Deribit label `16OCT26` → UTC millis. Unknown labels sort last. */
export function expiryOrder(label: string): number {
  const match = /^(\d{1,2})([A-Z]{3})(\d{2})$/.exec(label);
  const month = match ? EXPIRY_MONTH[match[2]] : undefined;
  if (!match || month == null) return Number.MAX_SAFE_INTEGER;
  return Date.UTC(2000 + Number(match[3]), month, Number(match[1]));
}

/** Linear fill of NaN holes, along each row and then each column. */
export function fillMissing(z: number[][]): number[][] {
  const rows = z.length;
  const cols = z[0]?.length ?? 0;
  const src = z.map((row) => row.slice());
  const miss = (v: number) => !Number.isFinite(v);
  const out = src.map((row) => row.slice());
  const bridge = (line: number[], anchors: number[]) => {
    if (!anchors.length) return;
    for (let i = 0; i < anchors[0]; i++) line[i] = line[anchors[0]];
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      for (let k = a + 1; k < b; k++) {
        const t = (k - a) / (b - a);
        line[k] = line[a] + (line[b] - line[a]) * t;
      }
    }
    const last = anchors[anchors.length - 1];
    for (let i = last + 1; i < line.length; i++) line[i] = line[last];
  };
  for (let r = 0; r < rows; r++) {
    const anchors: number[] = [];
    for (let c = 0; c < cols; c++) if (!miss(src[r][c])) anchors.push(c);
    bridge(out[r], anchors);
  }
  for (let c = 0; c < cols; c++) {
    const col = out.map((row) => row[c]);
    const anchors: number[] = [];
    for (let r = 0; r < rows; r++) if (!miss(col[r])) anchors.push(r);
    bridge(col, anchors);
    for (let r = 0; r < rows; r++) out[r][c] = col[r];
  }
  return out;
}
