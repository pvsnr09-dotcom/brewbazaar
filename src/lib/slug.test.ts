import { describe, expect, it } from "vitest";
import { MAX_SLUG_LENGTH, slugify } from "./slug";

describe("slugify", () => {
  it.each([
    ["Darjeeling First Flush", "darjeeling-first-flush"],
    ["  Nilgiri   Frost  ", "nilgiri-frost"],
    ["Café Mocha", "cafe-mocha"],
    ["India & Brazil Blend", "india-and-brazil-blend"],
    ["Monsoon Malabar AA!!", "monsoon-malabar-aa"],
    ["Earl Grey (Organic) — 2026", "earl-grey-organic-2026"],
    ["already-kebab-case", "already-kebab-case"],
  ])("%s → %s", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it("returns an empty string when nothing usable is left", () => {
    expect(slugify("!!! ---")).toBe("");
    expect(slugify("")).toBe("");
  });

  it("cuts long names at a word boundary, never ending in a hyphen", () => {
    const slug = slugify("word ".repeat(40));
    expect(slug.length).toBeLessThanOrEqual(MAX_SLUG_LENGTH);
    expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });
});
