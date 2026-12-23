export function asNumber(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["value", "v", "macd", "signal", "hist", "rsi", "atr", "funding", "oi"]) {
      const n = asNumber(o[k]);
      if (n != null) return n;
    }
  }
  return null;
}

export function bandFromUltimateDetail(
  detail: Record<string, unknown> | null | undefined,
): { lower: number; upper: number } | null {
  if (!detail) return null;
  const price = asNumber(detail.price_p50);
  const r10 = asNumber(detail.return_p10);
  const r50 = asNumber(detail.return_p50) ?? 0;
  const r90 = asNumber(detail.return_p90);
  if (price == null || !(price > 0) || r10 == null || r90 == null) return null;
  // spot ≈ price_p50 / exp(r50); edges = spot * exp(ri)
  const spot = price / Math.exp(r50);
  const lower = spot * Math.exp(r10);
  const upper = spot * Math.exp(r90);
  if (!(upper > lower) || !Number.isFinite(lower) || !Number.isFinite(upper)) return null;
  return { lower, upper };
}

export function resolveBandPayload(payload: unknown): { lower: number; upper: number } | null {
  if (!payload || typeof payload !== "object") return null;
  const obj = payload as Record<string, unknown>;
  if (typeof obj.lower === "number" && typeof obj.upper === "number") {
    return { lower: obj.lower, upper: obj.upper };
  }
  const pb = obj.price_bands;
  if (pb && typeof pb === "object") {
    const b = pb as Record<string, unknown>;
    if (typeof b.lower === "number" && typeof b.upper === "number") {
      return { lower: b.lower, upper: b.upper };
    }
  }
  const detail =
    obj.detail && typeof obj.detail === "object"
      ? (obj.detail as Record<string, unknown>)
      : obj;
  return bandFromUltimateDetail(detail);
}
