"use client";

import {lazy,Suspense} from "react";
import type { ComponentProps } from "react";
import type { IndicatorGuideBody as IndicatorBody, ToolGuideBody as ToolBody } from "./GuideCard";

export { GuideButton, GuideModal, InfoChip } from "./GuideShell";
export type { IndicatorStyle } from "./GuideCard";

// The card text and animated demos are about 40 KB of script. They are only needed once a card opens,
// so they load on demand and stay out of the page's startup bundle.
const IndicatorLoaded = lazy(() => import("./GuideCard").then((m) => ({default:m.IndicatorGuideBody})));
const ToolLoaded = lazy(() => import("./GuideCard").then((m) => ({default:m.ToolGuideBody})));

export function IndicatorGuideBody(props: ComponentProps<typeof IndicatorBody>) {
  return <Suspense fallback={null}><IndicatorLoaded {...props} /></Suspense>;
}

export function ToolGuideBody(props: ComponentProps<typeof ToolBody>) {
  return <Suspense fallback={null}><ToolLoaded {...props} /></Suspense>;
}
