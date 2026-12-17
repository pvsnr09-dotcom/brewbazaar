import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { GET as adminSummary } from "@/app/api/admin/summary/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as me } from "@/app/api/auth/me/route";
import { POST as signup } from "@/app/api/auth/signup/route";
import { db } from "@/lib/db";
import { hmac } from "@/server/auth/crypto";
import { hashPassword } from "@/server/auth/password";
import { SESSION_COOKIE, validateSessionToken } from "@/server/auth/session";
import { TEST_EMAIL_PATTERNS, deleteTestUsers } from "../support/test-db";

/** Every response body and Set-Cookie header seen in this file, for the leak test at the end. */
const seen: { route: string; text: string }[] = [];

const testEmail = () => `it+${randomUUID().slice(0, 12)}@example.test`;
const testIp = () =>
  `198.51.100.${Math.floor(Math.random() * 250) + 1}-${randomUUID().slice(0, 6)}`;

async function call(
  handler: (request: NextRequest) => Promise<Response>,
  route: string,
  {
    method = "GET",
    body,
    cookie,
    ip = testIp(),
    origin,
  }: {
    method?: string;
    body?: unknown;
    cookie?: string;
    ip?: string;
    origin?: string;
  } = {},
) {
  const headers: Record<string, string> = {
    "x-forwarded-for": ip,
    host: "localhost",
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = `${SESSION_COOKIE}=${cookie}`;
  if (origin) headers.origin = origin;
  const response = await handler(
    new NextRequest(`http://localhost${route}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const text = await response.text();
  const setCookie = response.headers.get("set-cookie") ?? "";
  seen.push({ route, text: `${text}\n${setCookie}` });
  const token = /bb_session=([^;]*)/.exec(setCookie)?.[1];
  return {
    status: response.status,
    text,
    json: JSON.parse(text || "{}"),
    token,
    setCookie,
    headers: response.headers,
  };
}

async function signUpUser(password = "assam-ctc-2026") {
  const email = testEmail();
  const result = await call(signup, "/api/auth/signup", {
    method: "POST",
    body: { email, password },
  });
  return { email, password, ...result };
}

afterAll(async () => {
  await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local);
  await db.$disconnect();
});

describe("sign-up", () => {
  it("creates a USER with a bcrypt hash (never the plain password) and logs it in", async () => {
    const { email, password, status, json, token } = await signUpUser();
    expect(status).toBe(201);
    expect(json.user).toMatchObject({ email, role: "USER" });
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const stored = await db.user.findUniqueOrThrow({
      where: { email },
      select: { role: true, passwordHash: true },
    });
    expect(stored.role).toBe("USER");
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$10\$/);
    expect(stored.passwordHash).not.toContain(password);
  });

  it("ignores a role sent by the client", async () => {
    const email = testEmail();
    const { json } = await call(signup, "/api/auth/signup", {
      method: "POST",
      body: { email, password: "assam-ctc-2026", role: "ADMIN" },
    });
    expect(json.user.role).toBe("USER");
  });

  it("rejects a duplicate email (case-insensitive) with 409", async () => {
    const { email } = await signUpUser();
    const again = await call(signup, "/api/auth/signup", {
      method: "POST",
      body: { email: email.toUpperCase(), password: "another-password-1" },
    });
    expect(again.status).toBe(409);
    expect(again.json.error).toBe("email_taken");
  });

  it("returns field errors for bad input, without echoing the password", async () => {
    const result = await call(signup, "/api/auth/signup", {
      method: "POST",
      body: { email: "nope", password: "short1" },
    });
    expect(result.status).toBe(400);
    expect(Object.keys(result.json.fieldErrors).sort()).toEqual([
      "email",
      "password",
    ]);
    expect(result.text).not.toContain("short1");
  });

  it("rate-limits sign-ups per IP (10 per hour)", async () => {
    const ip = testIp();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      statuses.push(
        (
          await call(signup, "/api/auth/signup", {
            method: "POST",
            ip,
            body: { email: "bad" },
          })
        ).status,
      );
    }
    // Validation runs before the limiter, so invalid requests are 400s and don't use up the quota.
    expect(statuses.every((s) => s === 400)).toBe(true);

    const valid: number[] = [];
    for (let i = 0; i < 11; i++) {
      valid.push(
        (
          await call(signup, "/api/auth/signup", {
            method: "POST",
            ip,
            body: { email: testEmail(), password: "assam-ctc-2026" },
          })
        ).status,
      );
    }
    expect(valid.slice(0, 10).every((s) => s === 201)).toBe(true);
    expect(valid[10]).toBe(429);
  });

  it("rejects a cross-site POST", async () => {
    const result = await call(signup, "/api/auth/signup", {
      method: "POST",
      origin: "https://evil.example",
      body: { email: testEmail(), password: "assam-ctc-2026" },
    });
    expect(result.status).toBe(403);
  });
});

describe("login", () => {
  it("logs in with the right password and stores only an HMAC of the token", async () => {
    const { email, password } = await signUpUser();
    const result = await call(login, "/api/auth/login", {
      method: "POST",
      body: { email, password },
    });
    expect(result.status).toBe(200);
    expect(result.json.user.email).toBe(email);
    expect(
      await db.session.findUnique({ where: { id: hmac(result.token!) } }),
    ).not.toBeNull();
    expect(
      await db.session.findUnique({ where: { id: result.token! } }),
    ).toBeNull();
  });

  it("gives an unknown email and a wrong password the very same 401", async () => {
    const { email } = await signUpUser();
    const wrong = await call(login, "/api/auth/login", {
      method: "POST",
      body: { email, password: "wrong-password-1" },
    });
    const unknown = await call(login, "/api/auth/login", {
      method: "POST",
      body: { email: testEmail(), password: "wrong-password-1" },
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.text).toBe(unknown.text);
    expect(wrong.token).toBeUndefined();
  });

  it("locks an email after 5 failed attempts, even for the right password, then a success clears it", async () => {
    const { email, password } = await signUpUser();
    for (let i = 0; i < 5; i++) {
      expect(
        (
          await call(login, "/api/auth/login", {
            method: "POST",
            body: { email, password: "nope-nope-1" },
          })
        ).status,
      ).toBe(401);
    }
    const locked = await call(login, "/api/auth/login", {
      method: "POST",
      body: { email, password },
    });
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);

    // Expire the window (as if 15 minutes passed); the right password then works and resets it.
    await db.rateLimit.updateMany({
      where: { key: { startsWith: "login:email:" } },
      data: { resetAt: new Date(Date.now() - 1000) },
    });
    expect(
      (
        await call(login, "/api/auth/login", {
          method: "POST",
          body: { email, password },
        })
      ).status,
    ).toBe(200);
  });

  it("does not throttle successful logins", async () => {
    const { email, password } = await signUpUser();
    const ip = testIp();
    for (let i = 0; i < 12; i++) {
      expect(
        (
          await call(login, "/api/auth/login", {
            method: "POST",
            ip,
            body: { email, password },
          })
        ).status,
      ).toBe(200);
    }
  });
});

describe("sessions and logout", () => {
  it("looks up the user behind a session cookie", async () => {
    const { email, token } = await signUpUser();
    const result = await call(me, "/api/auth/me", { cookie: token });
    expect(result.status).toBe(200);
    expect(result.json.user.email).toBe(email);
    expect((await validateSessionToken(token))?.email).toBe(email);
  });

  it("rejects no cookie, a malformed cookie and an unknown token", async () => {
    expect((await call(me, "/api/auth/me")).status).toBe(401);
    expect(
      (await call(me, "/api/auth/me", { cookie: "not-a-token" })).status,
    ).toBe(401);
    expect(
      (await call(me, "/api/auth/me", { cookie: "A".repeat(43) })).status,
    ).toBe(401);
  });

  it("rejects an expired session and deletes its row", async () => {
    const { token } = await signUpUser();
    const id = hmac(token!);
    const past = new Date(Date.now() - 60_000);
    await db.session.update({
      where: { id },
      data: { createdAt: new Date(past.getTime() - 1000), expiresAt: past },
    });
    expect((await call(me, "/api/auth/me", { cookie: token })).status).toBe(
      401,
    );
    expect(await db.session.findUnique({ where: { id } })).toBeNull();
  });

  it("logout deletes the session, so the old cookie stops working", async () => {
    const { token } = await signUpUser();
    const out = await call(logout, "/api/auth/logout", {
      method: "POST",
      cookie: token,
    });
    expect(out.status).toBe(200);
    expect(out.setCookie).toMatch(/bb_session=;/);
    expect(
      await db.session.findUnique({ where: { id: hmac(token!) } }),
    ).toBeNull();
    expect((await call(me, "/api/auth/me", { cookie: token })).status).toBe(
      401,
    );
  });
});

describe("roles", () => {
  it("rejects the admin API when logged out (401) and for a USER (403)", async () => {
    expect((await call(adminSummary, "/api/admin/summary")).status).toBe(401);
    const { token } = await signUpUser();
    const asUser = await call(adminSummary, "/api/admin/summary", {
      cookie: token,
    });
    expect(asUser.status).toBe(403);
    expect(asUser.json).toEqual({ error: "forbidden" });
  });

  it("allows the admin API for an ADMIN", async () => {
    const email = testEmail();
    const password = "admin-test-2026";
    await db.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        role: "ADMIN",
      },
    });
    const { token } = await call(login, "/api/auth/login", {
      method: "POST",
      body: { email, password },
    });
    const result = await call(adminSummary, "/api/admin/summary", {
      cookie: token,
    });
    expect(result.status).toBe(200);
    expect(result.json.summary.products).toBeGreaterThanOrEqual(30);
  });

  it("every user row has a role", async () => {
    expect(
      await db.user.count({ where: { role: { notIn: ["USER", "ADMIN"] } } }),
    ).toBe(0);
  });
});

describe("passwordHash never leaves the server (Phase 2 gate)", () => {
  it("is omitted from user queries by default", async () => {
    const { email } = await signUpUser();
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    expect(Object.keys(user)).not.toContain("passwordHash");
    expect(JSON.stringify(await db.user.findMany({ take: 50 }))).not.toMatch(
      /passwordHash|\$2[aby]\$\d{2}\$/,
    );
  });

  it("appears in none of the auth and account responses above", () => {
    expect(seen.length).toBeGreaterThan(40);
    const leaks = seen.filter(({ text }) =>
      /passwordHash|password_hash|\$2[aby]\$\d{2}\$/.test(text),
    );
    expect(leaks.map((l) => l.route)).toEqual([]);
  });
});
