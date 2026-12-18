"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CarTile } from "@/components/car-tile";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/shell";
import { Empty, ErrorState, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import type { CarListItem } from "@/lib/types";

const FILTERS = [["", "All"], ["pending_review", "Pending"], ["amended", "Amended"], ["approved", "Approved"]] as const;

function Cars() {
  const params = useSearchParams();
  const router = useRouter();
  const status = params.get("status") ?? "";
  const [q, setQ] = useState(params.get("q") ?? "");
  const [debounced, setDebounced] = useState(q);
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  const { data, error, reload } = useApi<CarListItem[]>(`/api/cars?status=${status}&q=${encodeURIComponent(debounced)}`, { every: 10000 });

  return (
    <>
      <PageHead title="Cars" sub="Each tile is one physical vehicle, grouped from its photos and confirmed by an inspector.">
        <div className="hstack" style={{ position: "relative" }}>
          <Icon name="search" size={18} style={{ position: "absolute", left: 16, opacity: .7, pointerEvents: "none" }} />
          <input data-testid="cars-search-input" className="input" style={{ borderRadius: 999, paddingLeft: 44, paddingRight: q ? 40 : 16, width: 280 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Plate, make or model" aria-label="Search cars" />
          {q && <button type="button" className="icon-btn sm" style={{ position: "absolute", right: 6, width: 32, height: 32 }} onClick={() => setQ("")} aria-label="Clear search"><Icon name="x" size={15} /></button>}
        </div>
      </PageHead>
      <div className="hstack wrap rise" role="tablist" aria-label="Filter by status" style={{ marginBottom: 20 }}>
        {FILTERS.map(([v, l]) => <button key={v} data-testid={`cars-filter-${v || "all"}`} role="tab" aria-selected={status === v} className={`pill sm ${status === v ? "active" : ""}`} onClick={() => router.replace(v ? `/cars?status=${v}` : "/cars")}>{l}</button>)}
        <span className="faint small" style={{ marginLeft: 8 }}>Tile colour: amber pending · violet amended · green clean · rose damage · blue incomplete</span>
      </div>
      {error && !data ? <div className="glass card"><ErrorState error={error} retry={reload} /></div>
        : !data ? <div className="grid g-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={300} />)}</div>
        : !data.length ? <div className="glass card"><Empty icon="car" title={q || status ? "No cars match" : "No cars yet"}>{q || status ? "Try a different search or filter." : <>Upload booth photos to begin. <Link href="/intake" className="pill sm accent" style={{ marginTop: 10 }}>Go to intake</Link></>}</Empty></div>
        : <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>{data.map((c, i) => <CarTile key={c.id} car={c} index={i % 12} />)}</div>}
    </>
  );
}

export default function CarsPage() {
  return <Suspense fallback={<Skeleton h={400} />}><Cars /></Suspense>;
}
