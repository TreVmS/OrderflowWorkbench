import { describe, expect, it } from "vitest";
import { alignToBars, fmtCoin, onchainAsset, onchainRequest } from "./onchain";

const H = 3_600_000;
const D = 24 * H;

describe("onchain helpers", () => {
  it("maps chart symbols to wave-1 assets", () => {
    expect(onchainAsset("BTCUSDT")).toBe("BTC");
    expect(onchainAsset("ETH-PERP")).toBe("ETH");
    expect(onchainAsset("SOLUSDC")).toBe("SOL");
    expect(onchainAsset("DOGEUSDT")).toBeNull();
    expect(onchainAsset("ARBUSDT")).toBe("ARB");
    expect(onchainAsset("BNBUSDT")).toBe("BNB");
    expect(onchainAsset("TRXUSDT")).toBe("TRX");
  });

  it("knows which views a coin has", () => {
    expect(onchainRequest("SOLUSDT", 2)).toBeNull();
    expect(onchainRequest("DOGEUSDT", 3)).toEqual({ metric: "stable_supply", asset: "ALL" });
    expect(onchainRequest("ETHUSDT", 0)).toEqual({ metric: "cex_netflow", asset: "ETH" });
    // Wave 2 coins have reserves and flows, but their own transfers are not scanned.
    expect(onchainRequest("TRXUSDT", 1)).toEqual({ metric: "cex_reserve", asset: "TRX" });
    expect(onchainRequest("BNBUSDT", 2)).toBeNull();
    expect(onchainRequest("ETHUSDT", 2)).toEqual({ metric: "transfers_net", asset: "ETH" });
  });

  it("holds a daily flow on intraday bars and leaves bars past the data empty", () => {
    const pts: [number, number][] = [[0, 5], [D, -3]];
    const bars = [-12 * H, 0, 12 * H, D, D + 12 * H, 2 * D];
    expect(alignToBars(pts, bars, D, "flow")).toEqual([null, 5, 5, -3, -3, null]);
  });

  it("sums hourly flows into a coarser bar and keeps the last level", () => {
    const pts: [number, number][] = [[0, 1], [H, 2], [2 * H, 3], [3 * H, 4]];
    expect(alignToBars(pts, [0, 2 * H], H, "flow")).toEqual([3, 7]);
    expect(alignToBars(pts, [0, 2 * H], H, "level")).toEqual([2, 4]);
  });

  it("formats coins and dollars", () => {
    expect(fmtCoin(1234.5, "BTC")).toBe("1,235 BTC");
    expect(fmtCoin(-2_500_000, "USDT")).toBe("−$2.5M");
    expect(fmtCoin(12_345, "ETH", true)).toBe("+12.3K ETH");
    expect(fmtCoin(null, "SOL")).toBe("—");
  });
});
