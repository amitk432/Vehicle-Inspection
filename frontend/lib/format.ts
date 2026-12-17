export const titleCase = (s: string | null | undefined) => (s ?? "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const CAMERA_LABEL: Record<string, string> = {
  frontleft: "Front left", frontright: "Front right", rearleft: "Rear left", rearright: "Rear right",
  front: "Front", rear: "Rear", left: "Left", right: "Right", top: "Top", under: "Under",
};
export const cameraLabel = (c: string | null) => (c ? CAMERA_LABEL[c] ?? titleCase(c) : "Unknown camera");

export const carTitle = (c: { make: string | null; model: string | null }) => (c.make && c.model ? `${c.make} ${c.model}` : "Unidentified vehicle");
export const bodyLabel = (b: string | null | undefined) => (b === "suv" || b === "mpv" ? b.toUpperCase() : titleCase(b ?? "body unknown"));
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

export const shortDate = (iso: string) => new Date(iso.endsWith("Z") ? iso : iso + "Z").toLocaleDateString(undefined, { month: "short", day: "2-digit", year: "numeric" });
export const timeAgo = (iso: string) => {
  const s = (Date.now() - new Date(iso.endsWith("Z") ? iso : iso + "Z").getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
export const bytes = (n: number) => {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n < 10 && i ? 1 : 0)} ${u[i]}`;
};

// Paint swatches for 3D: booth lighting skews measured hex, so named colours render with a canonical paint.
export const PAINT: Record<string, string> = {
  White: "#eceeef", "Pearl White": "#e6e4dc", Silver: "#b9bdc2", Grey: "#6e7279", Black: "#16171a", Red: "#a5121c", Maroon: "#5e1420",
  Blue: "#1f4aa0", Navy: "#1b2747", Green: "#285e3c", Beige: "#c9b892", Brown: "#5e4330", Orange: "#d96a1c", Yellow: "#e2b62a",
};
export const paintFor = (c: { colour_name: string | null; colour_hex: string | null }) => (c.colour_name && PAINT[c.colour_name]) || c.colour_hex || "#9aa0a8";

export const SEVERITY_TONE: Record<string, string> = { minor: "warn", moderate: "serious", severe: "critical", unrated: "" };
export const OUTCOME_TONE: Record<string, "amber" | "blue" | "rose" | "green" | "violet"> = { damage_found: "rose", no_damage_found: "green", incomplete: "blue" };
export const toneFor = (c: { status: string; outcome: string | null }) => (c.status === "approved" && c.outcome ? OUTCOME_TONE[c.outcome] : c.status === "amended" ? "violet" : "amber");
export const STATUS_LABEL: Record<string, string> = { pending_review: "Pending review", approved: "Approved", amended: "Amended · re-approve" };

/** The panel a booth camera mostly sees. A display hint only, never stored as the inspected panel. */
export const CAMERA_PANEL: Record<string, string> = { frontleft: "front_left_fender", frontright: "front_right_fender", rearleft: "rear_left_quarter", rearright: "rear_right_quarter", front: "front_bumper", rear: "rear_bumper", left: "front_left_door", right: "front_right_door" };
