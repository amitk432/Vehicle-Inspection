import { z } from "zod";

export const RoleSchema = z.enum(["admin", "inspector", "operator", "viewer"]);
export const BodyTypeSchema = z.enum(["suv", "sedan", "hatchback", "mpv", "pickup", "coupe"]);
export const FindingKindSchema = z.enum(["scratch", "dent", "paint_fade", "chip", "crack", "scuff", "rust", "misalignment", "other"]);
export const SeveritySchema = z.enum(["minor", "moderate", "severe", "unrated"]);

export const UserSchema = z.object({
  id: z.string().min(1),
  username: z.string().min(3),
  display_name: z.string().min(1),
  role: RoleSchema,
  active: z.boolean().optional(),
  created_at: z.string().optional(),
});

export const AuthStateSchema = z.object({ needs_setup: z.boolean() });
export const AuthSessionSchema = z.object({ user: UserSchema, csrf: z.string().min(8) });

export const DimsSchema = z.object({
  length: z.number().int(),
  width: z.number().int(),
  height: z.number().int(),
  wheelbase: z.number().int(),
});

export const ImageQualitySchema = z.object({
  sharpness: z.number(),
  brightness: z.number(),
  clipped_pct: z.number(),
  dark_pct: z.number(),
  vehicle_coverage_pct: z.number(),
  width: z.number().int(),
  height: z.number().int(),
});

export const ImageRecSchema = z.object({
  id: z.string(),
  batch_id: z.string(),
  name: z.string(),
  camera: z.string().nullable(),
  sha256: z.string().length(64),
  received_at: z.string(),
  status: z.enum(["queued", "processing", "done", "failed", "no_vehicle"]),
  error: z.string().nullable(),
  car_id: z.string().nullable(),
  grouping: z.string().nullable(),
  suggested_car_id: z.string().nullable(),
  suggestion_score: z.number().nullable(),
  vehicle_box: z.array(z.number()).nullable(),
  vehicle_score: z.number().nullable(),
  other_vehicles: z.number().nullable(),
  plates: z.array(z.array(z.number())).nullable(),
  plates_checked: z.boolean(),
  plate_text: z.string().nullable(),
  plate_prob: z.number().nullable(),
  colour_name: z.string().nullable(),
  colour_hex: z.string().nullable(),
  quality: ImageQualitySchema.nullable(),
  provenance: z.record(z.string(), z.unknown()).nullable(),
  group: z.string().nullable().optional(),
  group_size: z.number().int().optional(),
});

export const FindingSchema = z.object({
  id: z.string(),
  car_id: z.string(),
  image_id: z.string().nullable(),
  kind: FindingKindSchema,
  severity: SeveritySchema,
  panel: z.string(),
  box: z.array(z.number()).nullable(),
  note: z.string().nullable(),
  origin: z.enum(["human", "nim", "local"]),
  model_ref: z.string().nullable(),
  score: z.number().nullable(),
  screen: z.string().nullable(),
  screen_note: z.string().nullable(),
  status: z.enum(["proposed", "confirmed", "rejected"]),
  created_at: z.string(),
  updated_at: z.string(),
});

export const CarSchema = z.object({
  id: z.string(),
  plate_text: z.string().nullable(),
  plate_source: z.string().nullable(),
  make: z.string().nullable(),
  model: z.string().nullable(),
  body_type: z.string().nullable(),
  identity_source: z.string().nullable(),
  identity_score: z.number().nullable(),
  model_candidates: z.array(z.record(z.string(), z.unknown())),
  colour_name: z.string().nullable(),
  colour_hex: z.string().nullable(),
  colour_source: z.string().nullable(),
  dims: DimsSchema.nullable(),
  dims_source: z.string().nullable(),
  status: z.enum(["pending_review", "approved", "amended"]),
  outcome: z.enum(["damage_found", "no_damage_found", "incomplete"]).nullable(),
  version: z.number().int().min(1),
  created_at: z.string(),
  updated_at: z.string(),
});

export const CarListItemSchema = CarSchema.extend({
  image_count: z.number().int(),
  findings: z.record(z.string(), z.number()),
  cover_image_id: z.string().nullable(),
  cameras: z.array(z.string()),
  decided: z.number().int(),
  total: z.number().int(),
});

export const CarDetailSchema = CarSchema.extend({
  images: z.array(ImageRecSchema),
  findings: z.array(FindingSchema),
  suggested_images: z.array(ImageRecSchema),
  reports: z.array(
    z.object({
      id: z.string(),
      version: z.number().int(),
      outcome: z.string(),
      approved_at: z.string(),
      reason: z.string(),
    }),
  ),
  jobs: z.array(z.object({ kind: z.string(), status: z.string() })),
  last_nim_scan: z.object({ status: z.string(), error: z.string().nullable(), at: z.string() }).nullable(),
  panels: z.array(z.string()),
});

export const BatchUploadResultSchema = z.object({
  batch_id: z.string(),
  label: z.string(),
  results: z.array(
    z.object({
      name: z.string().nullable(),
      image_id: z.string().optional(),
      sha256: z.string().length(64).optional(),
      error: z.string().optional(),
    }),
  ),
});

export const ConnectorSchema = z.object({
  id: z.string(),
  kind: z.string(),
  name: z.string(),
  config: z.record(z.string(), z.unknown()),
  enabled: z.boolean(),
  availability: z.string(),
  last_scan_at: z.string().nullable(),
  last_result: z.record(z.string(), z.unknown()).nullable(),
});

export const NimSettingsSchema = z.object({
  configured: z.boolean(),
  hint: z.string().nullable(),
  enabled: z.boolean(),
  model: z.string(),
  models: z.array(z.string()),
  recommended: z.string().nullable(),
  last_test: z.record(z.string(), z.unknown()).nullable(),
  policy: z.string(),
});

export const CapabilitySchema = z.object({
  key: z.string(),
  label: z.string(),
  state: z.enum(["available", "missing", "unavailable", "enabled", "off"]),
  reason: z.string().nullable().optional(),
});

export const DashboardSchema = z.object({
  generated_at: z.string(),
  totals: z.record(z.string(), z.number()),
  images_by_status: z.record(z.string(), z.number()),
  cars_by_outcome: z.record(z.string(), z.number()),
  findings_by_kind: z.record(z.string(), z.number()),
  findings_by_severity: z.record(z.string(), z.number()),
  findings_by_panel: z.record(z.string(), z.number()),
  findings_by_origin: z.record(z.string(), z.number()),
  makes: z.record(z.string(), z.number()),
  activity: z.array(z.object({ day: z.string(), images: z.number(), findings: z.number(), approvals: z.number() })),
  calendar: z.object({ month: z.string(), today: z.number(), cars_by_day: z.record(z.string(), z.number()) }),
  recent_cars: z.array(CarListItemSchema),
  review_queue: z.array(CarListItemSchema),
  activity_feed: z.array(
    z.object({
      action: z.string(),
      entity: z.string(),
      entity_id: z.string().nullable(),
      reason: z.string().nullable(),
      at: z.string(),
      by: z.string(),
    }),
  ),
  queue: z.record(z.string(), z.number()),
  storage: z.object({ free_bytes: z.number(), total_bytes: z.number(), evidence_bytes: z.number() }),
  capabilities: z.array(CapabilitySchema),
});

export const ReportOutSchema = z.object({
  version: z.number().int(),
  outcome: z.enum(["damage_found", "no_damage_found", "incomplete"]),
  reason: z.string(),
  approved_at: z.string(),
  snapshot: z.object({
    car: z.record(z.string(), z.unknown()),
    findings: z.array(z.record(z.string(), z.unknown())),
    images: z.array(z.object({ id: z.string(), sha256: z.string(), camera: z.string().nullable(), name: z.string() })),
    damage_found: z.boolean(),
    coverage_complete: z.boolean(),
    outcome: z.string(),
    approved_by: z.object({ id: z.string(), name: z.string() }),
    approved_at: z.string(),
    disclaimer: z.string(),
  }),
});

export const CocoDatasetSchema = z.object({
  info: z.object({ description: z.string(), date_created: z.string(), note: z.string() }),
  categories: z.array(z.object({ id: z.number().int(), name: z.string() })),
  images: z.array(z.object({ id: z.string(), file_name: z.string(), width: z.number().nullable(), height: z.number().nullable() })),
  annotations: z.array(
    z.object({
      id: z.string(),
      image_id: z.string(),
      category_id: z.number().int(),
      bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
      area: z.number(),
      iscrowd: z.literal(0),
      attributes: z.object({ severity: z.string(), panel: z.string(), origin: z.string() }),
    }),
  ),
});

export const SystemInfoSchema = z.object({
  models: z.array(
    z.object({
      task: z.string(),
      file: z.string(),
      license: z.string(),
      source: z.string(),
      installed: z.boolean(),
      bytes: z.number().nullable(),
    }),
  ),
  capabilities: z.array(CapabilitySchema),
  runtime: z.string(),
});
