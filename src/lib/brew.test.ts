import { describe, expect, it } from "vitest";
import { formatBrewTime, stockState } from "./brew";

describe("formatBrewTime", () => {
  it.each([
    [30, "30 s"],
    [60, "1 min"],
    [120, "2 min"],
    [150, "2 min 30 s"],
    [180, "3 min"],
    [210, "3 min 30 s"],
    [600, "10 min"],
    [0, "0 s"],
  ])("%i s → %s", (seconds, text) => {
    expect(formatBrewTime(seconds)).toBe(text);
  });
});

describe("stockState", () => {
  it.each([
    [0, "out", "Out of stock"],
    [-2, "out", "Out of stock"],
    [1, "low", "Only 1 left"],
    [5, "low", "Only 5 left"],
    [6, "in", "In stock"],
    [60, "in", "In stock"],
  ])("stock %i → %s (%s)", (stock, tone, label) => {
    expect(stockState(stock)).toEqual({ tone, label });
  });
});
