// Mirrors backend/app/api responses. Keep in step with the FastAPI handlers.
export type Role = "admin" | "inspector" | "operator" | "viewer";
export type User = { id: string; username: string; display_name: string; role: Role; active?: boolean };
export type Dims = { length: number; width: number; height: number; wheelbase: number };
export type BodyType = "suv" | "sedan" | "hatchback" | "mpv" | "pickup" | "coupe";
export type FindingKind = "scratch" | "dent" | "paint_fade" | "chip" | "crack" | "scuff" | "rust" | "misalignment" | "other";
export type Severity = "minor" | "moderate" | "severe";

export type Candidate = {
  make: string | null; model: string | null; body_type?: string | null; similarity?: number; source: "siglip" | "nim";
  certainty?: string; evidence?: string; years?: string; provider_model?: string;
};

export type ImageRec = {
  id: string; batch_id: string; name: string; camera: string | null; sha256: string; received_at: string;
  status: "queued" | "processing" | "done" | "failed" | "no_vehicle"; error: string | null;
  car_id: string | null; grouping: string | null; suggested_car_id: string | null; suggestion_score: number | null;
  vehicle_box: number[] | null; vehicle_score: number | null; other_vehicles: number | null;
  plates: number[][] | null; plates_checked: boolean; plate_text: string | null; plate_prob: number | null;
  colour_name: string | null; colour_hex: string | null;
  quality: { sharpness: number; brightness: number; clipped_pct: number; dark_pct: number; vehicle_coverage_pct: number; width: number; height: number } | null;
  provenance: Record<string, unknown> | null;
  /** Car detail only: representative id of its duplicate/near-identical group, and the group's size. */
  group?: string | null; group_size?: number;
};

export type Finding = {
  id: string; car_id: string; image_id: string | null; kind: FindingKind; severity: Severity; panel: string;
  box: number[] | null; note: string | null; origin: "human" | "nim" | "local"; model_ref: string | null; score: number | null;
  screen: string | null; screen_note: string | null;
  status: "proposed" | "confirmed" | "rejected"; created_at: string; updated_at: string;
};

export type Car = {
  id: string; plate_text: string | null; plate_source: string | null; make: string | null; model: string | null;
  body_type: BodyType | null; identity_source: "siglip" | "nim" | "human" | null; identity_score: number | null;
  model_candidates: Candidate[]; colour_name: string | null; colour_hex: string | null; colour_source: string | null;
  dims: Dims | null; dims_source: string | null; status: "pending_review" | "approved" | "amended";
  outcome: "damage_found" | "no_damage_found" | "incomplete" | null; version: number; created_at: string; updated_at: string;
};

export type CarListItem = Car & { image_count: number; findings: Partial<Record<Finding["status"], number>>; cover_image_id: string | null; cameras: string[]; decided: number; total: number };

export type CarDetail = Car & {
  images: ImageRec[]; findings: Finding[]; suggested_images: ImageRec[];
  reports: { id: string; version: number; outcome: string; approved_at: string; reason: string }[];
  jobs: { kind: string; status: string }[];
  last_nim_scan: { status: string; error: string | null; at: string } | null;
  panels: string[];
};

export type Capability = { key: string; label: string; state: "available" | "missing" | "unavailable" | "enabled" | "off"; reason?: string | null };

export type Dashboard = {
  generated_at: string;
  totals: Record<"cars" | "images" | "unique_blobs" | "findings" | "confirmed" | "proposed" | "unassigned" | "with_suggestion" | "pending_review" | "approved" | "reports", number>;
  images_by_status: Record<string, number>;
  cars_by_outcome: Record<string, number>;
  findings_by_kind: Record<string, number>;
  findings_by_severity: Record<string, number>;
  findings_by_panel: Record<string, number>;
  findings_by_origin: Record<string, number>;
  makes: Record<string, number>;
  activity: { day: string; images: number; findings: number; approvals: number }[];
  calendar: { month: string; today: number; cars_by_day: Record<string, number> };
  recent_cars: CarListItem[];
  review_queue: CarListItem[];
  activity_feed: { action: string; entity: string; entity_id: string | null; reason: string | null; at: string; by: string }[];
  queue: Record<string, number>;
  storage: { free_bytes: number; total_bytes: number; evidence_bytes: number };
  capabilities: Capability[];
};

export type Batch = { id: string; label: string; source: string; created_at: string; counts: Record<string, number> };
export type Connector = { id: string; kind: string; name: string; config: { path?: string }; enabled: boolean; availability: string; last_scan_at: string | null; last_result: Record<string, number | string> | null };
export type NimSettings = { configured: boolean; hint: string | null; enabled: boolean; model: string; models: string[]; recommended: string | null; last_test: { ok: boolean; error?: string; at?: string; reply?: string; vision_models?: string[] } | null; policy: string };
export type CatalogEntry = { make: string; model: string; body_type: BodyType; dims: Dims };
