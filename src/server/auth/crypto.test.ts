import { afterEach, describe, expect, it, vi } from "vitest";
import { authSecret, hmac, isWellFormedToken, newSessionToken } from "./crypto";

const SECRET_A = "a".repeat(48);
const SECRET_B = "b".repeat(48);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("authSecret", () => {
  it("refuses a missing or short AUTH_SECRET", () => {
    vi.stubEnv("AUTH_SECRET", "");
    expect(() => authSecret()).toThrow(/AUTH_SECRET/);
    vi.stubEnv("AUTH_SECRET", "too-short");
    expect(() => authSecret()).toThrow(/at least 32/);
  });

  it("returns a long enough secret", () => {
    vi.stubEnv("AUTH_SECRET", SECRET_A);
    expect(authSecret()).toBe(SECRET_A);
  });
});

describe("hmac", () => {
  it("is deterministic 64-character hex for one secret", () => {
    vi.stubEnv("AUTH_SECRET", SECRET_A);
    expect(hmac("token")).toMatch(/^[0-9a-f]{64}$/);
    expect(hmac("token")).toBe(hmac("token"));
    expect(hmac("token")).not.toBe(hmac("other"));
  });

  it("changes with the secret, so a database dump alone can't link tokens", () => {
    vi.stubEnv("AUTH_SECRET", SECRET_A);
    const a = hmac("token");
    vi.stubEnv("AUTH_SECRET", SECRET_B);
    expect(hmac("token")).not.toBe(a);
  });
});

describe("session tokens", () => {
  it("are 43-character base64url values and never repeat", () => {
    const tokens = new Set(
      Array.from({ length: 200 }, () => newSessionToken()),
    );
    expect(tokens.size).toBe(200);
    for (const token of tokens) expect(isWellFormedToken(token)).toBe(true);
  });

  it.each([
    "",
    "short",
    `${"a".repeat(42)}=`,
    `${"a".repeat(42)}/`,
    "a".repeat(44),
  ])("rejects a malformed token: %j", (token) => {
    expect(isWellFormedToken(token)).toBe(false);
  });
});
