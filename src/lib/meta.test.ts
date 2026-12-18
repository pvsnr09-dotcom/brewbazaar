import { describe, expect, it } from "vitest";
import { META_DESCRIPTION_MAX, metaDescription } from "./meta";

describe("metaDescription", () => {
  it("keeps a short description as it is, with whitespace collapsed", () => {
    expect(metaDescription("  Bright,\n floral tea.  ")).toBe(
      "Bright, floral tea.",
    );
  });

  it("cuts a long description at a word boundary within 155 characters", () => {
    const long = "Malty Assam with notes of caramel and dark honey. ".repeat(6);
    const result = metaDescription(long);
    expect(result.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
    expect(result.endsWith("…")).toBe(true);
    expect(result).not.toMatch(/\s…$/);
    expect(long.startsWith(result.slice(0, -1))).toBe(true);
  });

  it("never exceeds the limit even with no spaces", () => {
    expect(metaDescription("x".repeat(400)).length).toBe(META_DESCRIPTION_MAX);
  });
});
