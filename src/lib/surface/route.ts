import {SURFACE_KINDS,type SurfaceKind} from "./kinds";
import type {MarketDataSource} from "@/lib/api/types";
export const optionModes = ["iv","gamma","delta"] as const;
export const isOptionMode = (kind:SurfaceKind) => optionModes.some(x=>x===kind);
const sources = new Set(["binance","bybit","okx","coinbase","hyperliquid","kraken","gate","bitget"]);
export function surfaceRoute(path:string,params:Pick<URLSearchParams,"get"|"has">) {
  const optionPage=path==="/options-surface";
  const mode=params.get("kind");
  const explicit=SURFACE_KINDS.find(x=>x.id===mode)?.id;
  // Older contract links used /surface?symbol=... with the IV tab implicit.
  const legacy=!mode && !params.has("exchange") && !params.has("preset") && (params.has("symbol")||params.has("u"));
  const kind:SurfaceKind=explicit??(optionPage||legacy?"iv":"liquidity");
  const raw=(params.get("symbol")||params.get("u")||"BTCUSDT").toUpperCase();
  const symbol=/^[A-Z0-9][A-Z0-9._-]{1,47}$/.test(raw) ? raw : "";
  const exchange=params.get("exchange")?.toLowerCase()??"";
  const venue=sources.has(exchange)?exchange as MarketDataSource:null;
  const nextPath=isOptionMode(kind)?"/options-surface":"/surface";
  const view=params.get("view")==="map"?"map":"3d";
  return {kind,symbol,venue,view,nextPath,redirect:nextPath!==path} as const;
}
