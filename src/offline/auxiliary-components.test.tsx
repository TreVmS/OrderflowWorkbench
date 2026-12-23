import {describe,it,expect} from "vitest";
import {renderToStaticMarkup as render} from "react-dom/server";
import {ASOF,fixtures} from "./fixtures";
import {liquidationFixture} from "./ExtraViews";
import {positioning} from "@/lib/options/positioning";
import {customMetricDef} from "@/lib/customMetrics/schema";
import {makeTrackedFlow} from "@/lib/hyperliquid/trackedFlow";
import {visibleBalance} from "@/lib/hyperliquid/coverage";
import type {MetricInstance} from "@/lib/layout";
import type {OptionsFeed} from "@/hooks/useOptions";
import AnalysisChart from "@/components/analysis/AnalysisChart";
import StudyInputs from "@/components/chart/BuiltinStudyInputs";
import ColorPicker from "@/components/chart/ColorPickerField";
import Sources from "@/components/chart/DataSourceSelector";
import {LineStyleFields,LevelsField} from "@/components/chart/IndicatorStyleFields";
import {SettingsDrawerShell} from "@/components/chart/SettingsDrawerShell";
import SuperChart from "@/components/chart/SuperChart";
import VarianceInputs from "@/components/chart/VarianceRatioInputs";
import {AddressExposure} from "@/components/hyperliquid/AddressExposure";
import {KnownPriceLadder} from "@/components/hyperliquid/KnownPriceLadder";
import PollTimeline from "@/components/hyperliquid/PollTimeline";
import TrackedFlow from "@/components/hyperliquid/TrackedFlowChart";
import ModelReport from "@/components/labs/ModelReportButton";
import ModelReview from "@/components/labs/ModelReviewBar";
import Controls from "@/components/liquidations/LiquidationControls";
import Ladders from "@/components/liquidations/LiquidationLevelsView";
import {ScreenerEvidence} from "@/components/market/ScreenerEvidence";
import {McAnalogPanel,McLiquidationsPanel} from "@/components/monteCarlo/MonteCarlo3Panels";
import ExpiryBook,{ExpiryAnswer} from "@/components/options/ExpiryBook";
import Coverage,{ChainNotice} from "@/components/options/QuoteCoverage";
import Surface from "@/components/options/SurfacePanel";
import Distribution from "@/components/panels/PaneDistView";
import Divider from "@/components/panels/PaneDivider";
import Toggle from "@/components/panels/PaneViewModeToggle";
import Details from "@/components/surface/SurfaceSnapshotDetails";
import Catalog from "@/components/ui/CatalogFolderBrowser";
import Floating from "@/components/ui/FloatingPanel";
import SeriesPlot from "@/components/ui/SeriesPlot";
import Unavailable from "@/components/ui/SourceUnavailable";
import {ToolbarButton} from "@/components/ui/ToolbarButton";

const f=fixtures("complete"), p=positioning(f.rows,ASOF), nothing=()=>{}, ru=false;
const instance:MetricInstance={id:"indicator",metricId:"rsi",layout:"stacked",pipelineTimeframe:"5m",visible:true};
const feed:OptionsFeed={ready:true,syncing:false,snapshotRetained:false,spot:100,updated:ASOF,rows:f.rows,trades:[],tapeSource:{underlying:"DEMO",state:"ready",rejected:0},loading:false,refreshing:false,snapshotMode:false,error:null,chainError:null,chainErrorStatus:null,availability:"ready",refetch:nothing,stateStatus:"READY",stateVersion:1,expectedContracts:f.rows.length,initializedContracts:f.rows.length,contractCount:f.rows.length,staleThresholdSeconds:90,source:"synthetic",streamStatus:"unavailable",deltaOf:()=>undefined};
const history=[[ASOF/1000-300,0,0,0,0,0,10,20,30],[ASOF/1000,0,0,0,0,0,12,24,31]];
const iso=new Date(ASOF).toISOString();
describe("auxiliary component markup with explicit fixture inputs",()=>{
 it("exposes a labelled chart and supports an empty composite pane",()=>{
  expect(render(<AnalysisChart title="Fixture analysis" traces={[]}/>)).toContain("Fixture analysis");
  expect(render(<SuperChart bars={[]} readingSeries={[]} catalog={[]}/>)).toContain("relative");
 });
 it("provides labelled, bounded parameters for both ordinary and variance-ratio indicators",()=>{
  const definition=customMetricDef("custom.hurst")!;
  expect(render(<StudyInputs instance={instance} ru={ru} onSave={nothing}/>)).toContain("Apply inputs");
  expect(render(<VarianceInputs instance={{...instance,metricId:"custom.hurst"}} definition={definition} onSave={nothing} ru={ru}/>)).toContain('type="number"');
  expect(render(<ColorPicker value="#123456" label="Highlight" onChange={nothing}/>)).toContain("#123456");
 });
 it("limits the venue selector to available choices and represents the selected item",()=>{
  const html=render(<Sources value="bybit" available={["bybit","okx"]} onChange={nothing}/>);
  expect(html).toContain('aria-selected="true"');expect(html).toContain("Bybit");expect(html).not.toContain("Binance");
 });
 it("contains real style, level and accessible settings controls",()=>{
  expect(render(<LineStyleFields ru={ru} lineStyle="dotted" onChange={nothing}/>)).toContain("Dotted");
  expect(render(<LevelsField ru={ru} levels={[0,10]} isDefault={false} fill={false} onChange={nothing} onReset={nothing} onFill={nothing}/>)).toContain("10");
  expect(render(<SettingsDrawerShell open={true} title="Chart settings" eyebrow="Fixture" onClose={nothing}>Evidence</SettingsDrawerShell>)).toContain("Evidence");
 });
 it("does not display absent exposure and does not fabricate a price ladder",()=>{
  const v=visibleBalance({state:"empty",polled_at:iso,read_at:iso,positions:[]});
  expect(render(<AddressExposure view={v} ru={ru}/>)).toBe("");
  expect(render(<KnownPriceLadder coin="DEMO" now={ASOF} ru={ru}/>)).toContain("No current mark");
 });
 it("renders two observation timestamps and a calculated tracked-flow series",()=>{
  expect(render(<PollTimeline history={history} ru={ru} range="1h" step={300000}/>)).toContain("Snapshots received");
  const data=makeTrackedFlow(history);expect(data.flowCount).toBe(2);expect(data.rows[1].cumulative).toBe(22);
  const html=render(<TrackedFlow data={data} ru={ru} withDay={false} reported={2} changes={[]} step={300000}/>);expect(html).toContain("At risk · USD");expect(html).not.toContain("No observations for this series.");
 });
 it("escapes report text and marks an unreviewed model without inventing validation",()=>{
  const html=render(<ModelReport filename="fixture.md" report="<em>synthetic</em>"/>);
  expect(html).toContain("&lt;em&gt;");expect(html).not.toContain("<em>");
  expect(render(<ModelReview model="Fixture" version="1" validity={undefined}/>)).toContain("not scheduled");
 });
 it("renders liquidation controls independently of the level-by-price canvas",()=>{
  const map=liquidationFixture("complete").map;
  expect(render(<Controls enabled={true} onEnabled={nothing} mode="both" onMode={nothing} opacity={.5} onOpacity={nothing} map={map} status="ready" error={null} symbol="DEMO"/>)).toContain("button");
  expect(render(<Ladders map={map} mode="both" ru={ru} selectedPrice={null} onSelectPrice={nothing}/>)).toContain("canvas");
 });
 it("reports missing evidence and marks an unavailable forecast instead of showing results",()=>{
  expect(render(<ScreenerEvidence row={f.board[0]} ru={ru} close={nothing}/>)).toContain("DEMO01");
  expect(render(<McLiquidationsPanel liq={{available:false,reason:"No fixture"}} ru={ru}/>)).toContain("No fixture");
  expect(render(<McAnalogPanel analog={{config:"fixture",features:[],neighbours:2,library:4,libraryFrom:ASOF-86400000,libraryTo:ASOF}} ru={ru}/>)).toContain("2 neighbours of 4");
 });
 it("shows expiry coverage, rejected chain status and selectable volatility panels",()=>{
  expect(render(<ExpiryAnswer pos={p} ru={ru} universeComplete={false}/>)).toContain("Universe unconfirmed");
  expect(render(<ExpiryBook pos={p} ru={ru} universeComplete={true} spot={100}/>)).toContain("OI");
  expect(render(<Coverage feed={feed} now={ASOF} ru={ru}/>)).toMatch(/quote/i);
  expect(render(<ChainNotice feed={feed} ru={ru} problem="Fixture incomplete"/>)).toContain("Fixture incomplete");
  expect(render(<Surface rows={f.rows} spot={100} range={null} term={[]}/>)).toMatch(/strike|smile|surface/i);
 });
 it("labels model panes and does not offer a capture for an unavailable snapshot",()=>{
  expect(render(<Distribution title="Fixture distribution" values={[2,4,5,7,9]}/>)).toContain("Fixture distribution");
  expect(render(<Divider onPointerDown={nothing} label="Resize pane"/>)).toContain('role="separator"');
  expect(render(<Toggle viewMode="distribution" onChange={nothing}/>)).toContain("button");
  expect(render(<Details snapshotKey={null} selectionKey="DEMO" unavailable={true} read={()=>null} ru={ru}/>)).toContain("disabled");
 });
 it("renders an empty catalogue, honest missing-source card and a gapped series",()=>{
  expect(render(<Catalog roots={[]} root={null} onSelectRoot={nothing} families={[]} family={null} onSelectFamily={nothing} familyLabel={String} leaves={[]} selectedIds={[]} onToggle={nothing} searching={true} searchHits={[]} onToggleSearchHit={nothing} selectAllLabel="All" emptySearchLabel="No matching fixtures" pickRootLabel="Pick folder" pickFamilyLabel="Pick family"/>)).toContain("No matching fixtures");
  expect(render(<Floating anchor={{current:null}} onClose={nothing} label="Nothing mounted">hidden</Floating>)).toBe("");
  expect(render(<SeriesPlot lines={[{label:"Demo",color:"blue",values:[2,null,4,6]}]} label="Gapped fixture" tick={String} format={String}/>)).toContain("Gapped fixture");
  expect(render(<Unavailable area="Fixture" title="No source" detail="No observations provided." retry={nothing}/>)).toContain("No observations provided.");
  expect(render(<ToolbarButton>Zoom in</ToolbarButton>)).toContain("Zoom in");
 });
});
