import {useMemo,useState} from "react";
import NativeChart from "@/components/chart/NativeChart";
import {Distribution} from "@/components/market/MarketOverviewPanels";
import {BreadthScale} from "@/components/market/BreadthScale";
import {useMarketCopy} from "@/components/market/marketCopy";
import {breadth} from "@/lib/marketBoard";
import OverviewPanel from "@/components/options/OverviewPanel";
import ChainPanel from "@/components/options/ChainPanel";
import StrikesPanel from "@/components/options/StrikesPanel";
import StrategyPanel from "@/components/options/StrategyPanel";
import FlowPanel from "@/components/options/FlowPanel";
import {type GexMode,type GexOrientation} from "@/components/options/GexChart";
import {ContractViewCache} from "@/lib/options/contractView";
import {listExpiries,summarize,termStructure} from "@/lib/options/analytics";
import Surface3D from "@/components/surface/Surface3D";
import HeatMap2D from "@/components/surface/HeatMap2D";
import type {Sample} from "@/components/surface/surfaceInk";
import {ObservedVolatilityWindows} from "@/components/labs/VolatilityEvidence";
import {TailRidge} from "@/components/labs/VarEvidencePanels";
import TerminalOutcomeDistribution from "@/components/monteCarlo/TerminalOutcomeDistribution";
import {RiskDistancePlot} from "@/components/hyperliquid/RiskDistancePlot";
import {RISK_BANDS} from "@/lib/hyperliquid/coverage";
import {ASOF,fixtures,SPOT,type Scenario} from "./fixtures";
import {Indicators,Heatmap,Fan,ChainContext} from "./ExtraViews";
const names=["Candles","Market breadth","Gamma profile","Option chain","Strikes","Surface","Strategy","Trade tape","Tail risk","Ending prices","Risk distance","Studies & drawings","Liquidation heatmap","Path fan","On-chain context"] as const;
type Page=typeof names[number];
export function Workbench(){
 const [page,setPage]=useState<Page>("Candles"),[scenario,setScenario]=useState<Scenario>("complete"),[map,setMap]=useState(false),[active,setActive]=useState<Sample|null>(null);
 const [mode,setMode]=useState<GexMode>("net"),[vertical,setVertical]=useState<GexOrientation>("horizontal"),[cum,setCum]=useState(false),[expiry,setExpiry]=useState("all");
 const [cache]=useState(()=>new ContractViewCache());
 const f=useMemo(()=>fixtures(scenario),[scenario]);const c=useMarketCopy(),b=useMemo(()=>breadth(f.board),[f]);
 const g=useMemo(()=>summarize(f.rows,{},ASOF),[f]),ex=useMemo(()=>listExpiries(f.rows,ASOF),[f]),term=useMemo(()=>termStructure(f.rows,ASOF),[f]);
 const bands=RISK_BANDS.map((x,i)=>({id:x.id,count:scenario==="empty"?0:i+2,usd:scenario==="empty"?0:(i+2)*150}));
 return <main className="archive"><header><div className="kicker">OFFLINE RESEARCH COMPONENTS</div><h1>Orderflow Workbench</h1><p>Deterministic synthetic examples. No account, external market feed, market snapshot, trading or forecast.</p></header>
 <nav aria-label="Analytical views">{names.map(n=><button key={n} aria-pressed={page===n} onClick={()=>setPage(n)}>{n}</button>)}</nav>
 <div className="controls"><label>Fixture <select aria-label="Fixture" value={scenario} onChange={e=>{setScenario(e.target.value as Scenario);setActive(null)}}><option value="complete">Complete</option><option value="partial">Partial observations</option><option value="empty">Empty input</option></select></label><span>DEMO · 03 Jan 2030 · 12:00 UTC</span></div>
 <section className="board" aria-label="Selected view"><h2>{page}</h2><div className="view" data-view={page}>
 {page==="Candles"&&<NativeChart candles={f.candles} title="Synthetic OHLC candles" enableDrawing controls height={395} profile="visible" cursorInterval={300} timeZone="UTC"/>}
 {page==="Market breadth"&&<><BreadthScale b={b} c={c}/><Distribution c={c} b={b} rows={f.board} numbered={false}/></>}
 {page==="Gamma profile"&&<OverviewPanel underlying="DEMO" summary={g} visible={g.strikes} term={term} gexMode={mode} onGexMode={setMode} cumulative={cum} onCumulative={setCum} orientation={vertical} onOrientation={setVertical}/>}
 {page==="Option chain"&&<ChainPanel rows={f.rows} underlying="DEMO" expiry={expiry} onExpiry={setExpiry} expiries={ex} now={ASOF} updated={ASOF} freshnessSeconds={90} viewCache={cache}/>}
 {page==="Strikes"&&<StrikesPanel rows={f.rows} underlying="DEMO" expiry={expiry} onExpiry={setExpiry} expiries={ex} summary={g} range={.2} asOf={ASOF}/>}
 {page==="Surface"&&<><button className="switch" onClick={()=>setMap(!map)}>{map?"Show 3D surface":"Show 2D map"}</button>{map?<HeatMap2D grid={f.grid} active={active} onSelect={setActive} className="surface-frame"/>:<Surface3D grid={f.grid} active={active} onSelect={setActive} className="surface-frame"/>}</>}
 {page==="Strategy"&&<StrategyPanel rows={f.rows} spot={SPOT} now={ASOF}/>}
 {page==="Trade tape"&&<FlowPanel underlying="DEMO" trades={f.tape} spot={SPOT} deltaOf={s=>f.rows.find(r=>r.sym===s)?.delta??undefined}/>}
 {page==="Tail risk"&&<><TailRidge rows={f.risk} ru={false} budgetPct={2}/><ObservedVolatilityWindows ru={false} windows={scenario==="empty"?[]:["1h","4h","24h"].map((h,i)=>({horizon:h,realized_trailing:scenario==="partial"&&i===1?null:{horizon_pct:.5+.25*i,annualized_pct:25+2*i}}))}/></>}
 {page==="Ending prices"&&<TerminalOutcomeDistribution values={f.values} median={100} range={{min:94,max:106}} symbol="DEMO" ru={false}/>}
 {page==="Risk distance"&&scenario==="empty"&&<p>No positioning observations were supplied.</p>}
 {page==="Risk distance"&&scenario!=="empty"&&<RiskDistancePlot side="long" bands={bands} partial={scenario!=="complete"} ru={false}/>}
 {page==="Studies & drawings"&&<Indicators/>}{page==="Liquidation heatmap"&&<Heatmap scenario={scenario}/>}{page==="Path fan"&&<Fan scenario={scenario}/>}{page==="On-chain context"&&<ChainContext scenario={scenario}/>}
 </div></section><footer>Charts using the external TradingView library: TradingView Lightweight Charts™. Copyright (с) 2025 TradingView, Inc. <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView</a>. Other plots use the original Canvas and SVG renderers.</footer></main>
}
