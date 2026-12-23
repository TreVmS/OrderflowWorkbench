"use client";

import { createContext, useContext, type ReactNode } from "react";
import { ChartSyncChannel, defaultChartSync } from "@/lib/chartTimeRange";

const Ctx = createContext<ChartSyncChannel>(defaultChartSync);

/** Charts below this provider sync with each other only (one Dashboard panel). */
export function ChartSyncProvider({ channel, children }: { channel: ChartSyncChannel; children: ReactNode }) {
  return <Ctx.Provider value={channel}>{children}</Ctx.Provider>;
}

/** The sync channel of the surrounding chart group; the page-wide one outside a Dashboard panel. */
export function useChartSync(): ChartSyncChannel {
  return useContext(Ctx);
}
