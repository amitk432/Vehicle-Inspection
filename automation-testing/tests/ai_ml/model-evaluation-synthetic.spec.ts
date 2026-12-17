import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../src/fixtures/studioFixture";
import { AUTOMATION_ROOT } from "../../src/core/environmentGuard";
import { recordOutcome, tagCase } from "../../src/core/testMeta";
import { boxIoU, type Box } from "../../src/ai/independentOracles";

function wilsonCi95(successes: number, total: number): [number, number] {
  if (total === 0) return [0, 0];
  const z = 1.96;
  const p = successes / total;
  const denom = 1 + (z * z) / total;
  const centre = (p + (z * z) / (2 * total)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total)) / denom;
  return [Math.max(0, Number((centre - half).toFixed(4))), Math.min(1, Number((centre + half).toFixed(4)))];
}

test.describe("Statistical AI/ML Evaluation Harness on Synthetic Manifest (Non-Production Baseline)", () => {
  test(
    "TC-EVAL-001 | Golden manifest enforces vehicle-disjoint splits & computes object/vehicle P/R/F1/IoU metrics",
    tagCase({
      tcId: "TC-EVAL-001",
      reqId: "EVAL-01",
      module: "AI_Evaluation",
      priority: "P1",
      suites: ["model_evaluation", "ai", "positive"],
    }),
    async () => {
      const manifestPath = path.join(
        AUTOMATION_ROOT,
        "test_data",
        "data_manifests",
        "synthetic_golden_manifest.json",
      );
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
        classification: string;
        splits: { records: { fixture_id: string; vehicle_id: string; split: string; expected_damage: string[] }[] };
      };
      expect(manifest.classification).toBe("SYNTHETIC_AND_AUTHORIZED_FIXTURES_ONLY");

      // Zero data leakage: each vehicle_id appears in only one split
      const splitByVehicle = new Map<string, Set<string>>();
      for (const r of manifest.splits.records) {
        const set = splitByVehicle.get(r.vehicle_id) ?? new Set<string>();
        set.add(r.split);
        splitByVehicle.set(r.vehicle_id, set);
      }
      for (const [vid, splits] of splitByVehicle.entries()) {
        expect(splits.size, `Vehicle ${vid} leaked across multiple splits`).toBe(1);
      }

      // Deterministic object-level IoU evaluation oracle check
      const gtBoxes: { id: string; box: Box; present: boolean }[] = [
        { id: "SYN-VEH-001-FL", box: [220, 310, 420, 360], present: true },
        { id: "SYN-VEH-002-Clean", box: [0, 0, 0, 0], present: false },
        { id: "SYN-VEH-003-Reflect", box: [0, 0, 0, 0], present: false },
      ];
      const predBoxes: Record<string, Box | null> = {
        "SYN-VEH-001-FL": [228, 312, 415, 358],
        "SYN-VEH-002-Clean": null,
        "SYN-VEH-003-Reflect": [210, 290, 340, 360], // simulated FP reflection
      };

      let tp = 0;
      let fp = 0;
      let fn = 0;
      let iouSum = 0;

      for (const gt of gtBoxes) {
        const pred = predBoxes[gt.id];
        if (gt.present && pred) {
          const iou = boxIoU(gt.box, pred);
          if (iou >= 0.5) {
            tp++;
            iouSum += iou;
          } else {
            fp++;
            fn++;
          }
        } else if (gt.present && !pred) {
          fn++;
        } else if (!gt.present && pred) {
          fp++;
        }
      }

      const precision = tp / (tp + fp);
      const recall = tp / (tp + fn);
      const f1 = (2 * precision * recall) / (precision + recall);
      const ci = wilsonCi95(tp, tp + fp);

      expect(iouSum).toBeGreaterThan(0.75);
      expect(f1).toBeGreaterThan(0.5);
      recordOutcome(
        "TC-EVAL-001",
        `Synthetic pipeline harness P=${precision.toFixed(2)} R=${recall.toFixed(2)} F1=${f1.toFixed(2)} CI95=[${ci[0]},${ci[1]}] (n=${gtBoxes.length}; NOT production accuracy)`,
      );
    },
  );
});
