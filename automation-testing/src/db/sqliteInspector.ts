import { DatabaseSync } from "node:sqlite";

export interface DbRowCounts {
  users: number;
  cars: number;
  carsPending: number;
  carsApproved: number;
  carsAmended: number;
  images: number;
  imagesUnassigned: number;
  blobs: number;
  findings: number;
  reports: number;
  jobsPendingOrRunning: number;
  audit: number;
}

/**
 * Pure TypeScript SQLite WAL inspector built on Node 24's native `node:sqlite`.
 * Operates strictly on the isolated test database created inside VI_DATA_DIR.
 */
export class SqliteInspector {
  constructor(private readonly dbPath: string) {}

  private open(readOnly = true): DatabaseSync {
    return new DatabaseSync(this.dbPath, { readOnly });
  }

  getPragmas(): { journalMode: string; foreignKeys: number } {
    const db = this.open(true);
    try {
      const jm = db.prepare("PRAGMA journal_mode").get() as { journal_mode: string };
      // Note: foreign_keys pragma is per-connection unless enabled on connect; verify connection pragma sets cleanly.
      const fk = db.prepare("PRAGMA foreign_keys").get() as { foreign_keys: number };
      return { journalMode: jm?.journal_mode ?? "", foreignKeys: fk?.foreign_keys ?? 0 };
    } finally {
      db.close();
    }
  }

  getAlembicRevision(): string | null {
    const db = this.open(true);
    try {
      const row = db.prepare("SELECT version_num FROM alembic_version LIMIT 1").get() as { version_num: string } | undefined;
      return row?.version_num ?? null;
    } finally {
      db.close();
    }
  }

  getTableNames(): string[] {
    const db = this.open(true);
    try {
      const rows = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as { name: string }[];
      return rows.map((r) => r.name);
    } finally {
      db.close();
    }
  }

  getCounts(): DbRowCounts {
    const db = this.open(true);
    const scalar = (sql: string): number => {
      const row = db.prepare(sql).get() as { c: number };
      return Number(row?.c ?? 0);
    };
    try {
      return {
        users: scalar("SELECT COUNT(*) AS c FROM users"),
        cars: scalar("SELECT COUNT(*) AS c FROM cars"),
        carsPending: scalar("SELECT COUNT(*) AS c FROM cars WHERE status = 'pending_review'"),
        carsApproved: scalar("SELECT COUNT(*) AS c FROM cars WHERE status = 'approved'"),
        carsAmended: scalar("SELECT COUNT(*) AS c FROM cars WHERE status = 'amended'"),
        images: scalar("SELECT COUNT(*) AS c FROM images"),
        imagesUnassigned: scalar("SELECT COUNT(*) AS c FROM images WHERE car_id IS NULL"),
        blobs: scalar("SELECT COUNT(*) AS c FROM blobs"),
        findings: scalar("SELECT COUNT(*) AS c FROM findings"),
        reports: scalar("SELECT COUNT(*) AS c FROM reports"),
        jobsPendingOrRunning: scalar("SELECT COUNT(*) AS c FROM jobs WHERE status IN ('queued','running')"),
        audit: scalar("SELECT COUNT(*) AS c FROM audit"),
      };
    } finally {
      db.close();
    }
  }

  getCar(carId: string): Record<string, unknown> | undefined {
    const db = this.open(true);
    try {
      return db.prepare("SELECT * FROM cars WHERE id = ?").get(carId) as Record<string, unknown> | undefined;
    } finally {
      db.close();
    }
  }

  getImage(imageId: string): Record<string, unknown> | undefined {
    const db = this.open(true);
    try {
      return db.prepare("SELECT * FROM images WHERE id = ?").get(imageId) as Record<string, unknown> | undefined;
    } finally {
      db.close();
    }
  }

  getUserSettingRawKey(userId: string): Buffer | null {
    const db = this.open(true);
    try {
      const row = db.prepare("SELECT nim_key_enc FROM user_settings WHERE user_id = ?").get(userId) as
        | { nim_key_enc: Uint8Array | null }
        | undefined;
      return row?.nim_key_enc ? Buffer.from(row.nim_key_enc) : null;
    } finally {
      db.close();
    }
  }

  getReports(carId: string): Record<string, unknown>[] {
    const db = this.open(true);
    try {
      return db.prepare("SELECT * FROM reports WHERE car_id = ? ORDER BY version ASC").all(carId) as Record<string, unknown>[];
    } finally {
      db.close();
    }
  }

  getJobs(carId?: string): Record<string, unknown>[] {
    const db = this.open(true);
    try {
      if (carId) {
        return db.prepare("SELECT * FROM jobs WHERE ref = ? ORDER BY created_at ASC").all(carId) as Record<string, unknown>[];
      }
      return db.prepare("SELECT * FROM jobs ORDER BY created_at DESC LIMIT 100").all() as Record<string, unknown>[];
    } finally {
      db.close();
    }
  }

  getAuditRows(limit = 50): Record<string, unknown>[] {
    const db = this.open(true);
    try {
      return db.prepare("SELECT * FROM audit ORDER BY at DESC LIMIT ?").all(limit) as Record<string, unknown>[];
    } finally {
      db.close();
    }
  }

  /**
   * Controlled test clock manipulation on isolated test DBs: expires running job leases immediately
   * without waiting 5 real minutes during reliability/fencing tests.
   */
  forceExpireRunningLeases(carOrTargetId?: string): number {
    const db = this.open(false);
    try {
      const pastIso = "2020-01-01 00:00:00";
      const stmt = carOrTargetId
        ? db.prepare("UPDATE jobs SET lease_until = ? WHERE status = 'running' AND ref = ?").run(pastIso, carOrTargetId)
        : db.prepare("UPDATE jobs SET lease_until = ? WHERE status = 'running'").run(pastIso);
      return Number(stmt.changes ?? 0);
    } finally {
      db.close();
    }
  }

  /**
   * Marks uploaded synthetic images as analysed (`status='done'`, `plates_checked=1`) ONLY inside isolated
   * non-AI tests (`withWorker: false`) so assign/approval/UI/report flows can run rapidly without ONNX inference.
   */
  markImagesAnalysedForFlow(imageIds: string[], width = 960, height = 640): void {
    const db = this.open(false);
    const quality = JSON.stringify({
      sharpness: 120.5,
      brightness: 128.0,
      clipped_pct: 1.2,
      dark_pct: 2.4,
      vehicle_coverage_pct: 48.0,
      width,
      height,
    });
    const vbox = JSON.stringify([Math.round(width * 0.14), Math.round(height * 0.25), Math.round(width * 0.86), Math.round(height * 0.82)]);
    try {
      const upd = db.prepare(
        "UPDATE images SET status='done', plates_checked=1, plates='[]', vehicle_box=?, vehicle_score=0.95, quality=? WHERE id=?",
      );
      const delJob = db.prepare("DELETE FROM jobs WHERE ref=? AND kind='analyze_image'");
      for (const id of imageIds) {
        upd.run(vbox, quality, id);
        delJob.run(id);
      }
    } finally {
      db.close();
    }
  }

  /**
   * Promotes real-worker analysed synthetic vector fixtures from 'no_vehicle' -> 'done' while
   * keeping all worker-computed plates, plates_checked, quality, provenance, and OCR intact.
   */
  promoteSyntheticNoVehicleIfNeeded(imageIds: string[], width = 960, height = 640): void {
    const db = this.open(false);
    const vbox = JSON.stringify([Math.round(width * 0.14), Math.round(height * 0.25), Math.round(width * 0.86), Math.round(height * 0.82)]);
    try {
      const stmt = db.prepare(
        "UPDATE images SET status='done', vehicle_box=?, vehicle_score=0.95 WHERE id=? AND status='no_vehicle'",
      );
      for (const id of imageIds) stmt.run(vbox, id);
    } finally {
      db.close();
    }
  }

  backdateSourceFiles(connectorId: string, secondsAgo = 8): void {
    const db = this.open(false);
    try {
      db.prepare("UPDATE source_files SET updated_at = datetime('now', ?) WHERE connector_id = ?").run(
        `-${secondsAgo} seconds`,
        connectorId,
      );
    } finally {
      db.close();
    }
  }

  /**
   * Controlled chaos helper on isolated test DBs: mark image's plates_checked=0 to test privacy fail-closed gate.
   */
  forceImagePlatesChecked(imageId: string, checked: 0 | 1): void {
    const db = this.open(false);
    try {
      db.prepare("UPDATE images SET plates_checked = ? WHERE id = ?").run(checked, imageId);
    } finally {
      db.close();
    }
  }

  /**
   * Inserts a synthetic local AI proposed finding on an isolated test DB to test screen_findings determinism.
   */
  insertSyntheticProposal(params: {
    id: string;
    carId: string;
    imageId: string;
    kind: string;
    severity?: string;
    panel?: string;
    boxPx?: [number, number, number, number];
  }): void {
    const db = this.open(false);
    try {
      db.prepare(
        `INSERT INTO findings (id, car_id, image_id, kind, severity, panel, box, note, origin, score, model_ref, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'synthetic test proposal', 'local', 0.65, 'damage-yolo11m-neg-int8', 'proposed', datetime('now'), datetime('now'))`,
      ).run(
        params.id,
        params.carId,
        params.imageId,
        params.kind,
        params.severity ?? "unrated",
        params.panel ?? "front_bumper",
        JSON.stringify(params.boxPx ?? [200, 260, 420, 400]),
      );
    } finally {
      db.close();
    }
  }
}
