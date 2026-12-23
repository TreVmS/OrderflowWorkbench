import type {IndicatorGuide} from "@/lib/chart/indicatorGuide";

/** Workbench's own 22×22 stroke glyphs for indicator kinds, same grid as the drawing tool icons. */
export const GUIDE_ICONS:Record<string,string>={
 momentum:"M2 14C5 14 5 6 8 6S11 16 14 16 17 8 20 8M16 4H20V8",
 trend:"M3 17 8 12 11 14 19 5M15 5H19V9",
 volatility:"M2 12H5L7 5 10 19 13 8 15 14 17 11H20",
 statistics:"M2 18C6 18 7 5 11 5S16 18 20 18M11 5V18M2 18H20",
 volume:"M4 18V12M8 18V8M12 18V14M16 18V5M20 18V10",
 liquidity:"M11 3C14 8 17 11 17 14A6 6 0 0 1 5 14C5 11 8 8 11 3Z",
 "on price":"M3 15C7 15 8 8 12 8S16 12 19 12M6 18V11M6 9V7M10 16V10M14 13V6M18 15V9",
 oscillator:"M2 5H20M2 17H20M2 11C5 7 7 7 9 11S13 15 15 11 18 7 20 9",
 derivatives:"M4 8H16L13 5M18 14H6L9 17",
 model:"M6 6A2 2 0 1 1 6 6.01M16 6A2 2 0 1 1 16 6.01M11 16A2 2 0 1 1 11 16.01M7.5 7.5 10 14.5M14.5 7.5 12 14.5M8 6H14",
};

export function GuideIcon({guide,size=16}:{guide:IndicatorGuide;size?:number}){
 const path=GUIDE_ICONS[guide.tags?.[0]?.en??""]??GUIDE_ICONS.oscillator;
 return <svg width={size} height={size} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>;
}
