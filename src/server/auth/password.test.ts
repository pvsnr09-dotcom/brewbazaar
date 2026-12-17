import { describe, expect, it } from "vitest";
import {
  BCRYPT_COST,
  dummyPasswordHash,
  hashPassword,
  verifyPassword,
} from "./password";

describe("password hashing (bcryptjs, cost 10)", () => {
  it("produces a cost-10 bcrypt hash that isn't the password", async () => {
    const hash = await hashPassword("assam-ctc-2026");
    expect(BCRYPT_COST).toBe(10);
    expect(hash).toMatch(/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/);
    expect(hash).not.toContain("assam-ctc-2026");
  });

  it("salts every hash", async () => {
    const [a, b] = await Promise.all([
      hashPassword("same"),
      hashPassword("same"),
    ]);
    expect(a).not.toBe(b);
  });

  it("verifies the right password and rejects a wrong one", async () => {
    const hash = await hashPassword("assam-ctc-2026");
    expect(await verifyPassword("assam-ctc-2026", hash)).toBe(true);
    expect(await verifyPassword("assam-ctc-2027", hash)).toBe(false);
  });

  it("has a real, reusable dummy hash that matches no password", async () => {
    const dummy = await dummyPasswordHash();
    expect(dummy).toMatch(/^\$2[aby]\$10\$/);
    expect(await dummyPasswordHash()).toBe(dummy);
    expect(await verifyPassword("", dummy)).toBe(false);
    expect(await verifyPassword("password", dummy)).toBe(false);
  });
});
