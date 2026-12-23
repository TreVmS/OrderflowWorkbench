"use client";
import {useMemo} from "react";
import {cursorCadence} from "@/lib/chart/cursorObservation";
import NativeChart,{type LiveSource,type ProfileMode} from "./NativeChart";
import {nativeCandles,nativeReadings,type InstanceStyle} from "@/lib/chart/nativeSeries";
import type {NativeCandle} from "@/lib/chart/nativeMath";
import type {Bar,ReadingSeries,ReadingSpec} from "@/lib/api/types";
interface Props{bars:Bar[];readingSeries:ReadingSeries[];catalog:ReadingSpec[];instanceStyles?:Record<string,InstanceStyle>;height?:number;fitToken?:number;enableDrawing?:boolean;drawingKey?:string|null;live?:LiveSource|null;profile?:ProfileMode;allTimeCandles?:NativeCandle[];/** The view reached the oldest bar: load an older page. */onNeedHistory?:()=>void;}
export default function SuperChart({bars,readingSeries,catalog,instanceStyles={},height=480,fitToken=0,enableDrawing=true,drawingKey=null,live=null,profile="off",allTimeCandles,onNeedHistory}:Props){
 const interval=cursorCadence(bars[0]?.timeframe);
 const candles=useMemo(()=>nativeCandles(bars),[bars]);const readings=useMemo(()=>nativeReadings(bars,readingSeries,catalog,instanceStyles),[bars,readingSeries,catalog,instanceStyles]);
 return <div className="relative w-full"><NativeChart cursorInterval={interval} candles={candles} traces={readings.overlays} bands={readings.bands} priceLines={readings.priceLines} markers={readings.markers} height={height} fitToken={fitToken} enableDrawing={enableDrawing} drawingKey={drawingKey} live={live} profile={profile} allTimeCandles={allTimeCandles} sync="publish" onNeedHistory={onNeedHistory}/>{readings.panes.map(trace=><div key={trace.id} className="border-t border-white/[.07]"><NativeChart cursorInterval={interval} traces={[trace]} title={trace.name} height={120} sync="follow"/></div>)}</div>;
}
