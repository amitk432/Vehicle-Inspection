import { describe, expect, it } from "vitest";
import { body, cameraPosition, panelAnchor, PROFILES } from "./geometry";

const X1 = { length: 4500, width: 1845, height: 1642, wheelbase: 2692 };

describe("per-car body geometry", () => {
  it("uses the car's real dimensions", () => {
    const b = body(X1, "suv");
    expect(b.L).toBeCloseTo(4.5);
    expect(b.xf - b.xr).toBeCloseTo(2.692);
    expect(Math.max(...b.cabin.map((p) => p[1]))).toBeCloseTo(1.642);
    expect(b.lower[0][0]).toBeCloseTo(2.25); // front bumper at +L/2
  });

  it("puts left panels on -Z and right panels on +Z", () => {
    const b = body(X1, "sedan");
    expect(panelAnchor(b, "front_left_door").pos[2]).toBeLessThan(0);
    expect(panelAnchor(b, "rear_right_quarter").pos[2]).toBeGreaterThan(0);
    expect(panelAnchor(b, "hood").pos[0]).toBeGreaterThan(panelAnchor(b, "trunk").pos[0]);
    expect(panelAnchor(b, "roof").pos[1]).toBeGreaterThan(b.H);
  });

  it("has a profile and an anchor for every body type and unknown panel", () => {
    for (const t of Object.keys(PROFILES) as (keyof typeof PROFILES)[]) {
      const a = panelAnchor(body(X1, t), "not_a_panel");
      expect(a.pos.every(Number.isFinite)).toBe(true);
    }
    expect(cameraPosition(body(X1), "frontleft")?.[0]).toBeGreaterThan(0);
    expect(cameraPosition(body(X1), "unknown")).toBeNull();
  });
});
