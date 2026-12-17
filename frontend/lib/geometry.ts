// Pure geometry for the per-car 3D body. Units: metres. Car faces +X, up is +Y, driver's right is +Z.
import type { BodyType, Dims } from "./types";

export type Profile = { hood: number; ws: number; rr: number; tail: number; belt: number; deck: number; nose: number; clearance: number; wheel: number };

// Normalised silhouettes (x: 0 = front bumper, 1 = rear bumper; y: 0 = sill, 1 = roof).
export const PROFILES: Record<BodyType, Profile> = {
  suv: { hood: 0.24, ws: 0.37, rr: 0.88, tail: 0.97, belt: 0.56, deck: 0.56, nose: 0.5, clearance: 0.2, wheel: 0.37 },
  sedan: { hood: 0.3, ws: 0.45, rr: 0.7, tail: 0.86, belt: 0.53, deck: 0.53, nose: 0.44, clearance: 0.14, wheel: 0.33 },
  hatchback: { hood: 0.26, ws: 0.41, rr: 0.85, tail: 0.96, belt: 0.53, deck: 0.53, nose: 0.45, clearance: 0.15, wheel: 0.31 },
  mpv: { hood: 0.18, ws: 0.33, rr: 0.92, tail: 0.98, belt: 0.5, deck: 0.5, nose: 0.48, clearance: 0.17, wheel: 0.33 },
  pickup: { hood: 0.25, ws: 0.36, rr: 0.54, tail: 0.58, belt: 0.56, deck: 0.56, nose: 0.52, clearance: 0.23, wheel: 0.4 },
  coupe: { hood: 0.33, ws: 0.5, rr: 0.66, tail: 0.88, belt: 0.5, deck: 0.5, nose: 0.4, clearance: 0.12, wheel: 0.34 },
};

export type Body = {
  L: number; W: number; H: number; WB: number; p: Profile;
  xf: number; xr: number; // axle X positions
  X: (n: number) => number; // normalised length -> world X
  Y: (n: number) => number; // normalised height -> world Y
  lower: [number, number][]; cabin: [number, number][];
  arches: { x: number; r: number }[];
};

export function body(dims: Dims, type: BodyType = "suv"): Body {
  const L = dims.length / 1000, W = dims.width / 1000, H = dims.height / 1000, WB = dims.wheelbase / 1000;
  const p = PROFILES[type] ?? PROFILES.suv;
  const ohF = Math.max(0.6, (L - WB) * 0.44);
  const X = (n: number) => L / 2 - n * L;
  const Y = (n: number) => p.clearance + n * (H - p.clearance);
  const xf = L / 2 - ohF, xr = xf - WB;
  // Lower body outline, clockwise from front sill.
  const lower: [number, number][] = [
    [X(0), Y(0.12)], [X(0), Y(p.nose * 0.9)], [X(0.02), Y(p.nose)], [X(0.08), Y(p.belt * 0.98)],
    [X(p.hood), Y(p.belt)], [X(p.tail), Y(p.deck)], [X(0.985), Y(p.deck - 0.02)], [X(1), Y(p.deck * 0.75)], [X(1), Y(0.1)],
  ];
  const cabin: [number, number][] = [[X(p.hood), Y(p.belt)], [X(p.ws), Y(1)], [X(p.rr), Y(1)], [X(p.tail), Y(p.deck)]];
  const r = p.wheel;
  return { L, W, H, WB, p, xf, xr, X, Y, lower, cabin, arches: [{ x: xf, r: r + 0.05 }, { x: xr, r: r + 0.05 }] };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Surface anchor + outward normal for a named panel on this body. */
export function panelAnchor(b: Body, panel: string): { pos: [number, number, number]; normal: [number, number, number] } {
  const { X, Y, p, W, xf, xr } = b;
  const side = W / 2 + 0.02;
  const s = panel.includes("left") ? -1 : panel.includes("right") ? 1 : 0;
  const mid = (a: number, c: number) => lerp(a, c, 0.5);
  const wheelY = p.wheel;
  const table: Record<string, [number, number, number, [number, number, number]]> = {
    front_bumper: [X(0) + 0.02, Y(0.28), 0, [1, 0, 0]],
    hood: [X(p.hood * 0.5), Y(p.belt) + 0.03, 0, [0.25, 1, 0]],
    windshield: [X(mid(p.hood, p.ws)), Y(mid(p.belt, 1)), 0, [0.6, 0.8, 0]],
    roof: [X(mid(p.ws, p.rr)), Y(1) + 0.03, 0, [0, 1, 0]],
    rear_windshield: [X(mid(p.rr, p.tail)), Y(mid(p.deck, 1)), 0, [-0.6, 0.8, 0]],
    trunk: [X(mid(p.tail, 1)), Y(p.deck) + 0.02, 0, [-0.3, 1, 0]],
    rear_bumper: [X(1) - 0.02, Y(0.28), 0, [-1, 0, 0]],
    front_left_fender: [mid(X(0.04), xf), Y(p.belt * 0.75), 0, [0, 0, 0]],
    front_right_fender: [mid(X(0.04), xf), Y(p.belt * 0.75), 0, [0, 0, 0]],
    front_left_door: [X(mid(p.hood, 0.52)), Y(p.belt * 0.55), 0, [0, 0, 0]],
    front_right_door: [X(mid(p.hood, 0.52)), Y(p.belt * 0.55), 0, [0, 0, 0]],
    rear_left_door: [X(0.62), Y(p.belt * 0.55), 0, [0, 0, 0]],
    rear_right_door: [X(0.62), Y(p.belt * 0.55), 0, [0, 0, 0]],
    rear_left_quarter: [mid(xr, X(0.97)), Y(p.belt * 0.75), 0, [0, 0, 0]],
    rear_right_quarter: [mid(xr, X(0.97)), Y(p.belt * 0.75), 0, [0, 0, 0]],
    left_mirror: [X(p.hood + 0.02), Y(p.belt) + 0.06, 0, [0, 0, 0]],
    right_mirror: [X(p.hood + 0.02), Y(p.belt) + 0.06, 0, [0, 0, 0]],
    left_sill: [mid(xf, xr), Y(0.05), 0, [0, 0, 0]],
    right_sill: [mid(xf, xr), Y(0.05), 0, [0, 0, 0]],
    front_left_wheel: [xf, wheelY, 0, [0, 0, 0]], front_right_wheel: [xf, wheelY, 0, [0, 0, 0]],
    rear_left_wheel: [xr, wheelY, 0, [0, 0, 0]], rear_right_wheel: [xr, wheelY, 0, [0, 0, 0]],
    headlight_left: [X(0) + 0.03, Y(p.nose * 0.9), -W * 0.33, [1, 0, 0]], headlight_right: [X(0) + 0.03, Y(p.nose * 0.9), W * 0.33, [1, 0, 0]],
    taillight_left: [X(1) - 0.03, Y(p.deck * 0.85), -W * 0.36, [-1, 0, 0]], taillight_right: [X(1) - 0.03, Y(p.deck * 0.85), W * 0.36, [-1, 0, 0]],
    unspecified: [0, Y(1) + 0.35, 0, [0, 1, 0]],
  };
  const [x, y, z0, n0] = table[panel] ?? table.unspecified;
  if (s !== 0 && !panel.startsWith("headlight") && !panel.startsWith("taillight")) {
    const out = panel.includes("mirror") ? side + 0.12 : panel.includes("wheel") ? side - 0.02 : side;
    return { pos: [x, y, s * out], normal: [0, 0, s] };
  }
  return { pos: [x, y, z0], normal: n0 };
}

/** Camera rig positions for booth camera codes (for the 3D overlay of where each photo was taken). */
export function cameraPosition(b: Body, code: string): [number, number, number] | null {
  const d = Math.max(b.L, 4) * 0.75;
  const map: Record<string, [number, number]> = {
    frontleft: [1, -1], frontright: [1, 1], rearleft: [-1, -1], rearright: [-1, 1], front: [1.3, 0], rear: [-1.3, 0], left: [0, -1.3], right: [0, 1.3],
  };
  const m = map[code];
  return m ? [m[0] * d * 0.8, 0.9, m[1] * d * 0.55] : null;
}
