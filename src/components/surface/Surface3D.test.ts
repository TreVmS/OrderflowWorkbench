import { describe, expect, it } from "vitest";
import { clampSurfacePitch, projectSurfacePoint, surfaceCameraHeight, SURFACE_VIEW_PRESETS } from "./Surface3D";

describe("clampSurfacePitch", () => {
  it("keeps the camera strictly above the XY plane", () => {
    expect(clampSurfacePitch(-10)).toBeCloseTo(-Math.PI / 2 + 0.015);
    expect(clampSurfacePitch(10)).toBe(-0.015);
    for (const pitch of [-100, -Math.PI / 2, -1, 0, 1, 100]) {
      expect(surfaceCameraHeight(pitch)).toBeGreaterThan(0);
    }
  });

  it("keeps iso, top, and side camera presets on the visible side", () => {
    expect(clampSurfacePitch(-0.72)).toBe(-0.72);
    expect(surfaceCameraHeight(SURFACE_VIEW_PRESETS.top.pitch)).toBeGreaterThan(0.999);
    expect(surfaceCameraHeight(SURFACE_VIEW_PRESETS.iso.pitch)).toBeGreaterThan(0);
    expect(surfaceCameraHeight(SURFACE_VIEW_PRESETS.side.pitch)).toBeGreaterThan(0);
    expect(SURFACE_VIEW_PRESETS.side.yaw).toBe(0);
    expect(clampSurfacePitch(-0.08)).toBe(-0.08);
    for (const invalid of [Number.NaN, Infinity, -Infinity]) {
      expect(clampSurfacePitch(invalid)).toBe(SURFACE_VIEW_PRESETS.iso.pitch);
      expect(surfaceCameraHeight(invalid)).toBeGreaterThan(0);
      expect(surfaceCameraHeight(invalid)).toBeLessThan(1);
    }
  });

  it("places larger values closer to the overhead camera at every grid corner", () => {
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        const low = projectSurfacePoint(SURFACE_VIEW_PRESETS.top, x, 0, z, 800, 600);
        const high = projectSurfacePoint(SURFACE_VIEW_PRESETS.top, x, 1.1, z, 800, 600);
        expect(high.d).toBeLessThan(low.d);
      }
    }
  });

  it("keeps the value axis upright in ISO and SIDE views", () => {
    for (const view of [SURFACE_VIEW_PRESETS.iso, SURFACE_VIEW_PRESETS.side]) {
      for (const x of [-1, 1]) {
        for (const z of [-1, 1]) {
          const low = projectSurfacePoint(view, x, 0, z, 800, 600);
          const high = projectSurfacePoint(view, x, 1.1, z, 800, 600);
          expect(high.sy).toBeLessThan(low.sy);
        }
      }
    }
  });
});
