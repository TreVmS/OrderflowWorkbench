"use client";

import {positive, finite, type Observation} from "@/lib/options/observations";
import { useMemo, useState } from "react";
import { listExpiries, type ChainRow } from "@/lib/options/analytics";
import { PRESETS, payoffAtExpiry, payoffNow, presetLegs, resolveLegs, summarizeStrategy, type Leg, type Preset } from "@/lib/options/strategy";

const usd = (v:Observation) => v===null?"—":`${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 })}`;
const W = 720, H = 280, PAD = { l: 70, r: 16, t: 14, b: 26 };
const field = "h-8 rounded border border-white/10 bg-[#0b111b] px-2 font-mono text-ui-sm text-whiteout outline-none focus:border-accent/60";

/** Strategy builder: pick legs from the chain (or a preset), see profit and loss at expiry and today, breakevens, limits and the chance of profit. */
export default function StrategyPanel({ rows, spot, now }: { rows: ChainRow[]; spot: number; now: number }) {
  const expiries = useMemo(() => listExpiries(rows, now), [rows, now]);
  const [exp, setExp] = useState<string>("");
  const expiry = expiries.find((e) => e.label === exp) ?? expiries.find((e) => e.dte >= 3) ?? expiries[0];
  const [presetWarning,setPresetWarning]=useState(false);
  const [legs, setLegs] = useState<Leg[]>([]);
  const [pick, setPick] = useState({ strike: 0, kind: 1 as 1 | -1 });
  const chainRows = useMemo(() => rows.filter((r) => r.exp === expiry?.label).sort((a, b) => a.strike - b.strike || b.kind - a.kind), [rows, expiry]);
  const strikes = useMemo(() => [...new Set(chainRows.map((r) => r.strike))], [chainRows]);
  const resolved = useMemo(() => resolveLegs(legs, rows), [legs, rows]);
  const sum = useMemo(() => summarizeStrategy(resolved,spot,legs.length,now), [resolved,spot,legs.length,now]);
  const curve = useMemo(() => {
    if(!sum.validPayoff)return null;
    const ks = resolved.map((l) => l.row.strike);
    const lo = Math.min(spot * 0.6, Math.min(...ks) * 0.9), hi = Math.max(spot * 1.4, Math.max(...ks) * 1.1);
    const n = 160;
    const xs = Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n);
    const exp_ = xs.map(s=>payoffAtExpiry(resolved,s)!);
    const markCurve = xs.map(s=>payoffNow(resolved,s,spot,now));
    const now_=markCurve.every((n):n is number=>finite(n))?markCurve:null;
    const all = [...exp_, ...(now_??[])];
    const y0 = Math.min(...all, 0), y1 = Math.max(...all, 0), pad = (y1 - y0) * 0.08 || 1;
    return { xs, exp_, now_, lo, hi, y0: y0 - pad, y1: y1 + pad };
  }, [resolved,spot,now,sum.validPayoff]);

  const add = (sym: string, side: 1 | -1) => setLegs((l) => (l.some((x) => x.sym === sym && x.side === side) ? l.map((x) => (x.sym === sym && x.side === side ? { ...x, qty: x.qty + 1 } : x)) : [...l, { sym, side, qty: 1 }]));
  const apply=(p:Preset)=>{if(!expiry)return;const next=presetLegs(p,rows,expiry.label);setPresetWarning(!next.length);if(next.length)setLegs(next);};
  const chosen = chainRows.find((r) => r.strike === (pick.strike || strikes[Math.floor(strikes.length / 2)]) && r.kind === pick.kind);

  const X = (v: number) => (curve ? PAD.l + ((v - curve.lo) / (curve.hi - curve.lo)) * (W - PAD.l - PAD.r) : 0);
  const Y = (v: number) => (curve ? PAD.t + (1 - (v - curve.y0) / (curve.y1 - curve.y0)) * (H - PAD.t - PAD.b) : 0);
  const path = (ys: number[]) => (curve ? `M${curve.xs.map((x, i) => `${X(x).toFixed(1)},${Y(ys[i]).toFixed(1)}`).join("L")}` : "");

  if (!expiries.length) return <div className="p-6 font-mono text-ui-sm text-neon-ash">No expiries in the chain yet.</div>;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-ui-xs text-neon-ash">Expiry
          <select className={field} value={expiry?.label} onChange={(e) => { setExp(e.target.value); setLegs([]); }}>
            {expiries.map((e) => <option key={e.label} value={e.label}>{e.label} · {e.dte.toFixed(1)}d</option>)}
          </select>
        </label>
        <span className="mx-1 text-neon-pewter">Presets</span>
        {PRESETS.map((p) => <button key={p} type="button" onClick={() => apply(p)} className="rounded border border-white/10 px-2 py-1 text-ui-xs text-neon-ash hover:text-whiteout">{p}</button>)}
        {legs.length > 0 && <button type="button" onClick={() => setLegs([])} className="ml-auto text-ui-xs text-neon-ash hover:text-whiteout">Clear</button>}
      </div>

      {presetWarning&&<p role="status" className="text-xs text-amber-300">Preset unavailable: distinct, priced contracts with the required deltas were not found. Existing legs were kept.</p>}
      {legs.length>0&&resolved.length!==legs.length&&<p role="status" className="text-xs text-amber-300">Contracts matched: {resolved.length}/{legs.length}. Complete pricing is withheld. Clear the selection or wait for all contracts.</p>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="min-w-0 rounded-lg border border-white/[0.08] p-3">
          {curve ? (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Strategy profit and loss">
              {[0.25, 0.5, 0.75].map((f) => { const v = curve.y0 + (curve.y1 - curve.y0) * f; return <g key={f}><line x1={PAD.l} x2={W - PAD.r} y1={Y(v)} y2={Y(v)} stroke="rgba(255,255,255,0.06)" /><text x={PAD.l - 8} y={Y(v) + 4} textAnchor="end" fontSize="10" fill="#7d8aa0">{usd(v)}</text></g>; })}
              <line x1={PAD.l} x2={W - PAD.r} y1={Y(0)} y2={Y(0)} stroke="rgba(255,255,255,0.35)" />
              <text x={PAD.l - 8} y={Y(0) + 4} textAnchor="end" fontSize="10" fill="#cfd8e6">0</text>
              <line x1={X(spot)} x2={X(spot)} y1={PAD.t} y2={H - PAD.b} stroke="#e5b66b" strokeDasharray="4 4" />
              <text x={X(spot) + 4} y={PAD.t + 10} fontSize="10" fill="#e5b66b">spot {spot.toLocaleString("en-US", { maximumFractionDigits: 0 })}</text>
              {curve.now_&&<path d={path(curve.now_)} fill="none" stroke="#7eb0ff" strokeWidth="1.5" strokeDasharray="5 3" />}
              <path d={path(curve.exp_)} fill="none" stroke="#f2f5fa" strokeWidth="2" />
              {sum.breakevens.map((b) => <g key={b}><circle cx={X(b)} cy={Y(0)} r="3.5" fill="#07090d" stroke="#f2f5fa" /><text x={X(b)} y={Y(0) - 8} textAnchor="middle" fontSize="10" fill="#cfd8e6">{b.toLocaleString("en-US", { maximumFractionDigits: 0 })}</text></g>)}
              {[curve.lo, spot, curve.hi].map((v, i) => <text key={i} x={X(v)} y={H - 8} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} fontSize="10" fill="#7d8aa0">{v.toLocaleString("en-US", { maximumFractionDigits: 0 })}</text>)}
            </svg>
          ) : <div className="flex h-48 items-center justify-center text-ui-sm text-neon-ash">{legs.length?"Payoff unavailable: each leg requires a matching contract and an observed premium for the same expiry.":"Add a contract or pick a preset to see the payoff."}</div>}
          <div className="mt-1 flex gap-4 font-mono text-ui-xs text-neon-pewter"><span><span className="text-whiteout">━</span> at expiry</span><span><span className="text-[#7eb0ff]">╍</span> today {curve&&!curve.now_?"(IV unavailable)":"(current implied vol)"}</span></div>
        </div>

        <div className="min-w-0 space-y-3">
          <div className="grid grid-cols-2 gap-2 font-mono text-ui-xs">
            {([
              ["Net premium", sum.netPremium===null?"—":`${sum.netPremium >= 0 ? "pay " : "receive "}${usd(Math.abs(sum.netPremium))}`],
              ["Max profit", sum.maxProfit == null ? (sum.validPayoff?"unlimited":"—") : usd(sum.maxProfit)],
              ["Max loss", sum.maxLoss == null ? (sum.validPayoff?"unlimited":"—") : usd(-sum.maxLoss)],
              ["Chance of profit", sum.popPct == null ? "—" : `${sum.popPct.toFixed(0)}%`],
              ["Delta", sum.delta?.toFixed(2)??"—"],
              ["Breakeven", sum.breakevens.length ? sum.breakevens.map((b) => b.toLocaleString("en-US", { maximumFractionDigits: 0 })).join(" · ") : "—"],
            ] as [string, string][]).map(([k, v]) => (
              <div key={k} className="rounded border border-white/[0.07] p-2"><div className="text-neon-pewter">{k}</div><div className="mt-0.5 text-ui-sm text-whiteout">{v}</div></div>
            ))}
          </div>
          <p className="text-ui-xs leading-snug text-neon-pewter">Premiums are the chain's mark prices; the real fill can differ. Chance of profit assumes a lognormal move with the legs' average implied volatility, and ignores fees and early exercise.</p>
        </div>
      </div>

      <div className="rounded-lg border border-white/[0.08]">
        <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] p-3">
          <span className="text-ui-xs text-neon-ash">Add</span>
          <select aria-label="Strike" className={field} value={chosen?.strike ?? ""} onChange={(e) => setPick((p) => ({ ...p, strike: Number(e.target.value) }))}>{strikes.map((k) => <option key={k} value={k}>{k.toLocaleString("en-US")}</option>)}</select>
          <select aria-label="Kind" className={field} value={pick.kind} onChange={(e) => setPick((p) => ({ ...p, kind: Number(e.target.value) as 1 | -1 }))}><option value={1}>Call</option><option value={-1}>Put</option></select>
          <button type="button" disabled={!chosen} onClick={() => chosen && add(chosen.sym, 1)} className="h-8 rounded bg-of-buy px-3 text-ui-sm text-whiteout disabled:opacity-40">Buy</button>
          <button type="button" disabled={!chosen} onClick={() => chosen && add(chosen.sym, -1)} className="h-8 rounded bg-of-sell px-3 text-ui-sm text-whiteout disabled:opacity-40">Sell</button>
          {chosen && <span className="font-mono text-ui-xs text-neon-pewter">mark {usd(finite(chosen.mark)&&positive(chosen.fwd)?chosen.mark*chosen.fwd:null)} · Δ {chosen.delta?.toFixed(2)??"—"} · IV {chosen.iv?.toFixed(0)??"—"}</span>}
        </div>
        {resolved.length > 0 && (
          <table className="w-full font-mono text-ui-xs">
            <thead><tr className="text-left text-neon-pewter"><th className="px-3 py-1.5 font-normal">Leg</th><th className="font-normal">Side</th><th className="font-normal">Qty</th><th className="text-right font-normal">Premium</th><th className="text-right font-normal">Delta</th><th /></tr></thead>
            <tbody>
              {resolved.map((l) => (
                <tr key={`${l.sym}${l.side}`} className="border-t border-white/[0.05]">
                  <td className="px-3 py-1.5 text-whiteout">{l.row.strike.toLocaleString("en-US")} {l.row.kind === 1 ? "C" : "P"} <span className="text-neon-pewter">{l.row.exp}</span></td>
                  <td className={l.side === 1 ? "text-of-buy-text" : "text-of-sell-text"}>{l.side === 1 ? "Buy" : "Sell"}</td>
                  <td><input aria-label="Quantity" type="number" min={0.1} step={0.1} value={l.qty} onChange={(e) => { const q = Number(e.target.value); setLegs((all) => all.map((x) => (x.sym===l.sym&&x.side===l.side ? { ...x, qty: q > 0 ? q : x.qty } : x))); }} className="h-6 w-16 rounded border border-white/10 bg-transparent px-1 text-whiteout" /></td>
                  <td className="text-right tabular-nums text-whiteout">{usd(l.premium===null?null:l.side*l.qty*l.premium)}</td>
                  <td className="text-right tabular-nums">{l.row.delta===null?"—":(l.side*l.qty*l.row.delta).toFixed(2)}</td>
                  <td className="pr-3 text-right"><button type="button" aria-label="Remove leg" onClick={() => setLegs((all) => all.filter(x=>x.sym!==l.sym||x.side!==l.side))} className="text-neon-ash hover:text-whiteout">×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
