import { describe, expect, it } from "vitest";
import { readCartCount, readErrorMessage } from "./cart-events";

describe("readCartCount", () => {
  it("reads a non-negative whole count, otherwise 0", () => {
    expect(readCartCount({ count: 3 })).toBe(3);
    for (const body of [
      null,
      {},
      { count: -1 },
      { count: 1.5 },
      { count: "3" },
      "3",
    ])
      expect(readCartCount(body)).toBe(0);
  });
});

describe("readErrorMessage", () => {
  it("uses the API message when there is one", () => {
    expect(readErrorMessage({ message: "Only 2 left." }, "x")).toBe(
      "Only 2 left.",
    );
    expect(readErrorMessage({ message: "" }, "fallback")).toBe("fallback");
    expect(readErrorMessage(null, "fallback")).toBe("fallback");
  });
});
