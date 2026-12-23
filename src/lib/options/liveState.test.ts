import { describe, expect, it } from "vitest";
import { applyOptionStreamBatch, applyOptionStreamMessage, optionsAvailability, type OptionsChainSnapshot } from "@/lib/options/liveState";

const snapshot: OptionsChainSnapshot = {
  underlying: "BTC",
  updated: 1000,
  rows: [["BTC-27MAR27-100000-C", 100_000, 1, 50, 48, 52, 0.5, 0.02, 0.1, -0.03, 12, 101_000, 0.01, 1000]],
  stateStatus: "READY",
  stateVersion: 20,
  expectedContracts: 1,
  initializedContracts: 1,
  contractCount: 1,
  lastUpdate: 1000,
  staleThresholdSeconds: 60,
  source: "deribit.websocket.ticker",
};

describe("option data availability", () => {
  it("does not invent chain synchronization when the first request is rejected", () => {
    expect(optionsAvailability(undefined, 401, false)).toBe("unavailable");
    expect(optionsAvailability(undefined, 503, false)).toBe("unavailable");
    expect(optionsAvailability(undefined, undefined, true)).toBe("loading");
  });
  it("blocks a cached ready chain after access is revoked", () => {
    expect(optionsAvailability(snapshot, 401, false)).toBe("unavailable");
    expect(optionsAvailability(snapshot, 403, false)).toBe("unavailable");
  });
  it("shows syncing only for a received upstream chain state", () => {
    expect(optionsAvailability({ ...snapshot, stateStatus: "INITIALIZING", initializedContracts: 0 }, undefined, false)).toBe("syncing");
    expect(optionsAvailability(snapshot, undefined, false)).toBe("ready");
    expect(optionsAvailability({ ...snapshot, rows: [] }, undefined, false)).toBe("syncing");
  });
  it("keeps a nearly complete chain usable while the upstream re-syncs", () => {
    const rows = Array.from({ length: 1500 }, () => snapshot.rows[0]);
    const partial = { ...snapshot, rows, stateStatus: "RESYNCING" as const, expectedContracts: 1572, initializedContracts: 1500, contractCount: 1572 };
    expect(optionsAvailability(partial, undefined, false)).toBe("ready");
    expect(optionsAvailability({ ...partial, initializedContracts: 900 }, undefined, false)).toBe("syncing");
    expect(optionsAvailability({ ...partial, stateStatus: "INITIALIZING" }, undefined, false)).toBe("syncing");
    expect(optionsAvailability({ ...partial, stateStatus: "STALE" }, undefined, false)).toBe("syncing");
  });
});

describe("applyOptionStreamBatch", () => {
  it("matches ordered lifecycle, update, insert and deletion events", () => {
    const events = [
      { channel: "options.state", type: "state", underlying: "BTC", state_version: 21, state_status: "DEGRADED" },
      { channel: "options.chain", type: "update", underlying: "BTC", state_version: 22, symbol: "BTC-27MAR27-100000-C", received_timestamp: 1200, changes: { delta: 0.7 } },
      { channel: "options.chain", type: "update", underlying: "BTC", state_version: 23, symbol: "BTC-27MAR27-90000-P", received_timestamp: 1300, changes: { strike: 90000, delta: -0.3 } },
      { channel: "options.chain", type: "delete", underlying: "BTC", state_version: 24, symbol: "BTC-27MAR27-100000-C" },
      { channel: "other", type: "noop" },
    ];
    let sequential = snapshot;
    for (const event of events) {
      const result = applyOptionStreamMessage(sequential, event);
      if (result.kind === "applied") sequential = result.snapshot;
    }
    expect(applyOptionStreamBatch(snapshot, events)).toEqual({ kind: "applied", snapshot: sequential });
    expect(snapshot.rows).toHaveLength(1);
    expect(snapshot.rows[0][6]).toBe(0.5);
  });

  it("resyncs on a missing version before publishing partial changes", () => {
    expect(applyOptionStreamBatch(snapshot, [
      { channel: "options.state", state_version: 21 },
      { channel: "options.state", state_version: 23 },
    ])).toEqual({ kind: "resync" });
  });
});

describe("applyOptionStreamMessage", () => {
  it("applies a partial contract update while preserving untouched fields", () => {
    const result = applyOptionStreamMessage(snapshot, {
      channel: "options.chain",
      type: "update",
      underlying: "BTC",
      symbol: "BTC-27MAR27-100000-C",
      state_version: 21,
      state_status: "READY",
      received_timestamp: 1100,
      changes: { mark_iv: 55, delta: 0.61, gamma: null, received_timestamp: 1100 },
    });
    expect(result.kind).toBe("applied");
    if (result.kind !== "applied") return;
    expect(result.snapshot.stateVersion).toBe(21);
    expect(result.snapshot.rows[0][3]).toBe(55);
    expect(result.snapshot.rows[0][6]).toBe(0.61);
    expect(result.snapshot.rows[0][7]).toBeNull(); // explicit withdrawal; only absent keys retain their observation
    expect(result.snapshot.lastUpdate).toBe(1100);
  });

  it("resyncs after a skipped state version", () => {
    const result = applyOptionStreamMessage(snapshot, {
      channel: "options.chain",
      type: "update",
      underlying: "BTC",
      symbol: "BTC-27MAR27-100000-C",
      state_version: 22,
      changes: { delta: 0.7 },
    });
    expect(result).toEqual({ kind: "resync" });
  });

  it("applies lifecycle status and contract deletion versions", () => {
    const state = applyOptionStreamMessage(snapshot, {
      channel: "options.state",
      type: "state",
      underlying: "BTC",
      state_version: 21,
      state_status: "RESYNCING",
      expected_contracts: 2,
      initialized_contracts: 1,
    });
    expect(state.kind).toBe("applied");
    if (state.kind !== "applied") return;
    expect(state.snapshot.stateStatus).toBe("RESYNCING");
    expect(state.snapshot.expectedContracts).toBe(2);
    const deleted = applyOptionStreamMessage(state.snapshot, {
      channel: "options.chain",
      type: "delete",
      underlying: "BTC",
      symbol: "BTC-27MAR27-100000-C",
      state_version: 22,
    });
    expect(deleted.kind).toBe("applied");
    if (deleted.kind !== "applied") return;
    expect(deleted.snapshot.rows).toHaveLength(0);
    expect(deleted.snapshot.contractCount).toBe(0);
  });
});

describe('observed option quote fields',()=>{
 it('normalizes USD stablecoin premiums without changing base OI or price signs',()=>{const r=applyOptionStreamMessage(snapshot,{channel:'options.chain',type:'update',underlying:'BTC',symbol:snapshot.rows[0][0],state_version:21,changes:{quote_currency:'USDC',underlying_price:100000,bid:900,ask:1100,volume:12}});expect(r.kind).toBe('applied');if(r.kind!=='applied')return;expect(r.snapshot.rows[0][14]).toBe(.009);expect(r.snapshot.rows[0][15]).toBe(.011);expect(r.snapshot.rows[0][16]).toBe(12);expect(r.snapshot.rows[0][10]).toBe(12);});
 it('leaves absent quotes unknown and does not create a negative volume',()=>{const r=applyOptionStreamMessage(snapshot,{channel:'options.chain',type:'update',underlying:'BTC',symbol:snapshot.rows[0][0],state_version:21,changes:{bid:null,ask:0,volume:-1}});expect(r.kind).toBe('applied');if(r.kind!=='applied')return;expect(r.snapshot.rows[0].slice(14,17)).toEqual([null,0,null]); /* numeric zero is visible, not an executable quote */});
});
