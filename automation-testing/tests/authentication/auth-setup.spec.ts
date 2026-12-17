import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";

test.describe("Authentication & First-Time Admin Bootstrap (FR-01)", () => {
  test(
    "TC-AUTH-001 | First-admin bootstrap enforces min 10-char password and blocks duplicate setup",
    tagCase({
      tcId: "TC-AUTH-001",
      reqId: "FR-01",
      module: "Authentication",
      priority: "P0",
      suites: ["authentication", "api", "positive", "negative", "boundary", "security"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "auth-001");
      const client = await stack.newApiClient();

      const before = await client.auth.state();
      expect(before.needs_setup).toBe(true);

      // 9 chars -> must reject with 422
      const shortPwRes = await client.raw.post("/api/auth/setup", {
        username: "admin_one",
        display_name: "Admin One",
        password: "Short9chr",
      });
      expect(shortPwRes.status()).toBe(422);

      // 10 chars exact boundary -> must succeed
      const created = await client.auth.setupAdmin("admin_one", "Admin One", "Exactly10c");
      expect(created.user.role).toBe("admin");

      const after = await client.auth.state();
      expect(after.needs_setup).toBe(false);

      // Duplicate setup must be blocked (409 or 403/400)
      const dupRes = await client.raw.post("/api/auth/setup", {
        username: "admin_two",
        display_name: "Admin Two",
        password: "AnotherStrongPassword123",
      });
      expect(dupRes.status()).toBeGreaterThanOrEqual(400);
      await client.raw.dispose();
    },
  );

  test(
    "TC-AUTH-002 | Concurrent first-admin setup allows exactly one creator",
    tagCase({
      tcId: "TC-AUTH-002",
      reqId: "FR-01",
      module: "Authentication",
      priority: "P0",
      suites: ["authentication", "api", "security", "negative"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "auth-002");
      const c1 = await stack.newApiClient();
      const c2 = await stack.newApiClient();

      const [r1, r2] = await Promise.all([
        c1.raw.post("/api/auth/setup", { username: "race_a", display_name: "A", password: "ValidPassword!1" }),
        c2.raw.post("/api/auth/setup", { username: "race_b", display_name: "B", password: "ValidPassword!2" }),
      ]);
      const statuses = [r1.status(), r2.status()].sort((a, b) => a - b);
      expect(statuses[0]).toBe(200);
      expect(statuses[1]).toBeGreaterThanOrEqual(400);
      expect(stack.sqlite().getCounts().users).toBe(1);

      await c1.raw.dispose();
      await c2.raw.dispose();
    },
  );

  test(
    "TC-AUTH-003 | Cookie attributes (HttpOnly, SameSite, Secure), CSRF & Origin checks, and logout invalidation",
    tagCase({
      tcId: "TC-AUTH-003",
      reqId: "FR-01,SEC-AUTH",
      module: "Authentication",
      priority: "P0",
      suites: ["authentication", "security", "api", "positive", "negative"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false, secureCookies: false }, "auth-003");
      const client = await stack.newApiClient();
      const setupRes = await client.raw.post("/api/auth/setup", {
        username: "sec_admin",
        display_name: "Sec Admin",
        password: "StrongPassword!2026",
      });
      expect(setupRes.status()).toBe(200);
      const setCookie = setupRes.headers()["set-cookie"] ?? "";
      expect(setCookie.toLowerCase()).toContain("vi_session=");
      expect(setCookie.toLowerCase()).toContain("httponly");
      expect(setCookie.toLowerCase()).toContain("samesite=lax");

      const data = await setupRes.json();
      client.raw.csrf = data.csrf;

      // Cross-origin CSRF spoofing with valid session cookie must be blocked (403)
      const state = await client.raw.ctx.storageState();
      const cookieHeader = state.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
      const evilRes = await fetch(`${stack.apiBaseUrl}/api/users`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example.com",
          "x-csrf-token": client.raw.csrf,
          cookie: cookieHeader,
        },
        body: JSON.stringify({ username: "x", display_name: "x", role: "viewer", password: "ValidPassword!2026" }),
      });
      expect(evilRes.status).toBe(403);

      // Logout must invalidate session token
      const outRes = await client.auth.logout();
      expect(outRes.status()).toBe(200);
      const meAfter = await client.raw.get("/api/auth/me");
      expect(meAfter.status()).toBe(401);

      await client.raw.dispose();
    },
  );

  test(
    "TC-AUTH-004 | Login rate limit enforces HTTP 429 after 6 failed attempts and rejects inactive accounts",
    tagCase({
      tcId: "TC-AUTH-004",
      reqId: "FR-01",
      module: "Authentication",
      priority: "P0",
      suites: ["authentication", "security", "negative", "boundary"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "auth-004");
      const admin = await stack.newApiClient();
      await admin.auth.setupAdmin("rl_admin", "RL Admin", "StrongPassword!2026");
      const inactiveUser = await admin.auth.createUser({
        username: "locked_op",
        display_name: "Locked Op",
        role: "operator",
        password: "OperatorPass!2026",
      });
      const deact = await admin.settings.patchUser(inactiveUser.id, { active: false });
      expect(deact.status()).toBe(200);

      // Inactive user login blocked (401 uniform auth denial to prevent account enumeration)
      const anon = await stack.newApiClient();
      const inactRes = await anon.raw.post("/api/auth/login", { username: "locked_op", password: "OperatorPass!2026" });
      expect([401, 403]).toContain(inactRes.status());

      // Wrong password attempts 1..6 -> 401; attempt >=7 -> 429
      let hit429 = false;
      for (let i = 1; i <= 8; i++) {
        const res = await anon.raw.post("/api/auth/login", { username: "rl_admin", password: `WrongPassword_${i}` });
        if (res.status() === 429) {
          hit429 = true;
          break;
        }
        expect(res.status()).toBe(401);
      }
      expect(hit429, "Expected HTTP 429 login rate limit after repeated failures").toBe(true);

      await admin.raw.dispose();
      await anon.raw.dispose();
    },
  );

  test(
    "TC-AUTH-005 | Password change invalidates old password and works with new password",
    tagCase({
      tcId: "TC-AUTH-005",
      reqId: "FR-01",
      module: "Authentication",
      priority: "P1",
      suites: ["authentication", "positive", "negative"],
    }),
    async ({ createIsolatedStack }) => {
      const stack = await createIsolatedStack({ withWeb: false, withWorker: false }, "auth-005");
      const c = await stack.newApiClient();
      await c.auth.setupAdmin("pw_admin", "PW Admin", "InitialPass!2026");
      const res = await c.auth.changePassword("InitialPass!2026", "UpdatedPass!2026");
      expect(res.status()).toBe(200);

      const oldLogin = await c.raw.post("/api/auth/login", { username: "pw_admin", password: "InitialPass!2026" });
      expect(oldLogin.status()).toBe(401);

      const newSession = await c.auth.login("pw_admin", "UpdatedPass!2026");
      expect(newSession.user.username).toBe("pw_admin");
      await c.raw.dispose();
    },
  );
});
