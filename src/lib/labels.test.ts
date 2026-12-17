import { describe, expect, it } from "vitest";
import { productTypeLabel, roastLevelLabel } from "./labels";

describe("labels", () => {
  it.each([
    ["LIGHT", "Light roast"],
    ["MEDIUM", "Medium roast"],
    ["MEDIUM_DARK", "Medium-dark roast"],
    ["DARK", "Dark roast"],
  ] as const)("roast level %s reads as %s", (level, label) => {
    expect(roastLevelLabel(level)).toBe(label);
  });

  it("labels product types", () => {
    expect(productTypeLabel("TEA")).toBe("Tea");
    expect(productTypeLabel("COFFEE")).toBe("Coffee");
  });
});
