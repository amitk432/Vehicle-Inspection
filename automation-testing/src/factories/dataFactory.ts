import { faker } from "@faker-js/faker";

export function seedFaker(seed = 20261217): void {
  faker.seed(seed);
}

export function makePlateNumber(seedOffset = 0): string {
  faker.seed(20261217 + seedOffset);
  const states = ["MH", "KA", "DL", "TN", "GJ", "TS"];
  const st = states[seedOffset % states.length];
  const rto = String((seedOffset % 89) + 10);
  const series = faker.string.alpha({ length: 2, casing: "upper" });
  const num = String(1000 + ((seedOffset * 137) % 8999));
  return `${st}${rto}${series}${num}`;
}

export function makeUserSpec(role: "viewer" | "operator" | "inspector" | "admin", suffix: string) {
  return {
    username: `${role}_${suffix}`.toLowerCase().replace(/[^a-z0-9_.-]/g, "_").slice(0, 48),
    display_name: `${role.charAt(0).toUpperCase() + role.slice(1)} ${suffix}`,
    role,
    password: `ValidPass!_${suffix}_2026`,
  };
}

export const CAMERA_FILENAME_CASES: { filename: string; expectedCamera: string }[] = [
  { filename: "FrontLeft_001.jpg", expectedCamera: "frontleft" },
  { filename: "front-left-frame2.png", expectedCamera: "frontleft" },
  { filename: "FRONT_RIGHT_09.webp", expectedCamera: "frontright" },
  { filename: "rear left 10.jpg", expectedCamera: "rearleft" },
  { filename: "RearRight.22.jpg", expectedCamera: "rearright" },
  { filename: "front_cam1.jpg", expectedCamera: "front" },
  { filename: "rear-view.jpg", expectedCamera: "rear" },
  { filename: "left_003.png", expectedCamera: "left" },
  { filename: "right(4).webp", expectedCamera: "right" },
  { filename: "top_dome_1.jpg", expectedCamera: "top" },
  { filename: "under_bay_1.jpg", expectedCamera: "under" },
  { filename: "IMG_20261217_001.jpg", expectedCamera: "Unknown" },
  { filename: "dscn0099.jpg", expectedCamera: "Unknown" },
];

export const FINDING_TAXONOMY = [
  "scratch",
  "dent",
  "paint_fade",
  "chip",
  "crack",
  "scuff",
  "rust",
  "misalignment",
  "other",
] as const;

export const SEVERITY_VALUES = ["minor", "moderate", "severe"] as const;

export const BODY_TYPES = ["suv", "sedan", "hatchback", "mpv", "pickup", "coupe"] as const;

export const APPLICATION_PANELS = [
  "front_bumper",
  "hood",
  "windshield",
  "roof",
  "rear_windshield",
  "trunk",
  "rear_bumper",
  "front_left_fender",
  "front_left_door",
  "rear_left_door",
  "rear_left_quarter",
  "left_mirror",
  "left_sill",
  "front_right_fender",
  "front_right_door",
  "rear_right_door",
  "rear_right_quarter",
  "right_mirror",
  "right_sill",
  "front_left_wheel",
  "front_right_wheel",
  "rear_left_wheel",
  "rear_right_wheel",
  "headlight_left",
  "headlight_right",
  "taillight_left",
  "taillight_right",
  "unspecified",
] as const;
