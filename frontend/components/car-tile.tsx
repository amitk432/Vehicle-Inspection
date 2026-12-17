import Link from "next/link";
import { cameraLabel, carTitle, paintFor, plural, shortDate, STATUS_LABEL, toneFor } from "@/lib/format";
import type { Car } from "@/lib/types";
import { Icon } from "./icons";

type TileCar = Car & { image_count: number; cover_image_id?: string | null; decided?: number; total?: number; cameras?: string[] | number };

/** Tinted glass tile. Tint = review state: amber pending, violet amended, green clean, rose damage, blue incomplete. */
export function CarTile({ car, index = 0 }: { car: TileCar; index?: number }) {
  const pct = car.total ? Math.round(((car.decided ?? 0) / car.total) * 100) : car.status === "approved" ? 100 : 0;
  const cams = Array.isArray(car.cameras) ? car.cameras : [];
  return (
    <Link href={`/cars/${car.id}`} className={`tile ${toneFor(car)} rise`} style={{ ["--i" as string]: index }} aria-label={`${carTitle(car)}, ${car.plate_text ?? "no plate"}, ${STATUS_LABEL[car.status]}`}>
      <div className="hstack" style={{ justifyContent: "space-between" }}>
        <span className="tchip">{shortDate(car.created_at)}</span>
        <span className="tchip" title="Paint (estimated)"><span className="swatch" style={{ background: paintFor(car), marginRight: 6 }} />{car.colour_name ?? "Colour ?"}</span>
      </div>
      {car.cover_image_id && <div className="cover"><img src={`/api/images/${car.cover_image_id}/file?variant=thumb`} alt="" loading="lazy" /></div>}
      <h3>{carTitle(car)}{car.make && car.identity_source !== "human" && <span className="tchip" style={{ height: 22, fontSize: 11, marginLeft: 8, verticalAlign: "middle" }} title="Ranked by the local model; an inspector has not confirmed it">suggested</span>}{car.outcome === "damage_found" && <Icon name="alert" size={18} />}</h3>
      <div className="meta"><span className="mono">{car.plate_text ?? "Plate not read"}</span><span className="tchip" style={{ height: 26, fontSize: 12 }}>{STATUS_LABEL[car.status]}</span></div>
      <div>
        <div className="meta" style={{ marginBottom: 6, fontSize: 12.5 }}><span>Findings reviewed</span><span className="mono">{car.total ? `${car.decided}/${car.total}` : "none yet"}</span></div>
        <div className="bar"><i style={{ width: `${pct}%` }} /></div>
      </div>
      <div className="meta">
        <div className="stack-avatars" aria-label={`${cams.length} camera views`}>
          {cams.slice(0, 4).map((c, i) => <span key={c} style={{ background: ["#5b8def", "#f2a33a", "#e2667a", "#3fb67f"][i % 4] }} title={cameraLabel(c)}>{cameraLabel(c).split(" ").map((w) => w[0]).join("").toUpperCase()}</span>)}
        </div>
        <span className="tchip" style={{ height: 26, fontSize: 12 }}>{plural(car.image_count, "image")}</span>
      </div>
    </Link>
  );
}
