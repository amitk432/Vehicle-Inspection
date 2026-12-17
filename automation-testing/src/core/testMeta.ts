import { test } from "@playwright/test";

export type RiskPriority = "P0" | "P1" | "P2" | "P3";

export interface CaseMeta {
  tcId: string;
  reqId: string;
  module: string;
  priority: RiskPriority;
  suites: string[];
}

export function tagCase(meta: CaseMeta): { tag: string[]; annotation: { type: string; description: string }[] } {
  const tags = [
    `@${meta.priority}`,
    ...meta.suites.map((s) => (s.startsWith("@") ? s : `@${s}`)),
  ];
  return {
    tag: tags,
    annotation: [
      { type: "testCaseId", description: meta.tcId },
      { type: "requirement", description: meta.reqId },
      { type: "module", description: meta.module },
      { type: "priority", description: meta.priority },
    ],
  };
}

export function recordOutcome(tcId: string, detail: string): void {
  test.info().annotations.push({ type: "measured", description: `${tcId}: ${detail}` });
}
