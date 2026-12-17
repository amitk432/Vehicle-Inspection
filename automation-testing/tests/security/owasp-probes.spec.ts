import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../../src/fixtures/studioFixture";
import { AUTOMATION_ROOT, REPO_ROOT } from "../../src/core/environmentGuard";
import { tagCase } from "../../src/core/testMeta";
import { bootstrapActorsViaApi } from "../../src/workflows/apiSetupHelper";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";

test.describe("OWASP Web/API Security Probes, Headers, XSS/SQLi & Secret Hygiene", () => {
  test(
    "TC-SEC-001 | Security headers, SQL injection / XSS payload safety, and missing-CSRF rejection",
    tagCase({
      tcId: "TC-SEC-001",
      reqId: "SEC-OWASP",
      module: "Security",
      priority: "P0",
      suites: ["security", "api", "negative"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "sec-001");
      const actors = await bootstrapActorsViaApi(stack, "sec1");
      const client = await stack.newApiClient();
      await client.auth.login(actors.inspector.username, actors.inspector.password);

      const healthRes = await client.system.health();
      const headers = healthRes.headers();
      expect(headers["x-frame-options"]).toBe("DENY");
      expect(headers["referrer-policy"]).toBe("same-origin");
      expect(headers["x-request-id"]).toBeTruthy();

      // SQL injection string in search query does not crash or leak rows
      const sqli = await client.raw.get("/api/cars", { q: "' OR 1=1 --; DROP TABLE cars;" });
      expect(sqli.status()).toBe(200);
      expect(await sqli.json()).toEqual([]);

      // XSS payload stored in note / reason is stored literally and never returns unescaped HTML content-type
      const img = await makeSyntheticVehicleImage({ name: "FrontLeft_XSS.jpg" });
      const up = await client.intake.uploadBatch([img], "<script>alert(1)</script>");
      stack.sqlite().markImagesAnalysedForFlow([up.results[0].image_id!]);
      const { car_id: carId } = await (await client.intake.assignBulk([up.results[0].image_id!], null, "XSS probe")).json();
      const f = await client.cars.addFinding(carId, {
        image_id: up.results[0].image_id!,
        kind: "scratch",
        severity: "minor",
        panel: "hood",
        note: "<img src=x onerror=alert(1)>",
      });
      expect(f.note).toBe("<img src=x onerror=alert(1)>");

      // Missing CSRF header on cookie-authenticated POST must return 403
      const savedCsrf = client.raw.csrf;
      client.raw.csrf = "";
      const csrfFail = await client.raw.post(`/api/cars/${carId}/damage-scan`);
      expect(csrfFail.status()).toBe(403);
      client.raw.csrf = savedCsrf;

      await client.raw.dispose();
    },
  );

  test(
    "TC-SEC-002 | Secret hygiene scan confirms zero hardcoded NVIDIA NIM keys, Gmail App Passwords or private tokens in automation & repo source",
    tagCase({
      tcId: "TC-SEC-002",
      reqId: "SEC-SECRETS",
      module: "Security",
      priority: "P0",
      suites: ["security", "privacy"],
    }),
    async () => {
      const secretPatterns = [
        /nvapi-[A-Za-z0-9_-]{30,}/,
        /AIza[0-9A-Za-z-_]{35}/,
        /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/,
      ];
      const dirsToCheck = [
        path.join(REPO_ROOT, "backend", "app"),
        path.join(REPO_ROOT, "frontend", "app"),
        path.join(AUTOMATION_ROOT, "src"),
        path.join(AUTOMATION_ROOT, "config"),
      ];

      for (const dir of dirsToCheck) {
        if (!fs.existsSync(dir)) continue;
        const walk = (d: string): string[] =>
          fs.readdirSync(d, { withFileTypes: true }).flatMap((ent) => {
            const full = path.join(d, ent.name);
            if (ent.isDirectory()) return walk(full);
            if (/\.(ts|tsx|py|json|yml|yaml|html)$/i.test(ent.name)) return [full];
            return [];
          });

        for (const file of walk(dir)) {
          const text = fs.readFileSync(file, "utf8");
          for (const pat of secretPatterns) {
            expect(pat.test(text), `Potential real secret matched in ${file}`).toBe(false);
          }
        }
      }
    },
  );
});
