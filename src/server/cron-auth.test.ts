import { describe, expect, it } from "vitest";
import { isCronAuthorised } from "./cron-auth";

describe("isCronAuthorised", () => {
  const secret = "s3cret-value-for-tests";

  it("accepts exactly 'Bearer <secret>'", () => {
    expect(isCronAuthorised(`Bearer ${secret}`, secret)).toBe(true);
  });

  it.each([
    ["no header", null],
    ["a wrong secret", "Bearer nope"],
    ["the secret without Bearer", secret],
    ["a different scheme", `Basic ${secret}`],
    ["a longer value", `Bearer ${secret}x`],
  ])("rejects %s", (_label, header) => {
    expect(isCronAuthorised(header, secret)).toBe(false);
  });

  it("rejects everything when no secret is configured", () => {
    expect(isCronAuthorised("Bearer ", undefined)).toBe(false);
    expect(isCronAuthorised("Bearer ", "")).toBe(false);
  });
});
