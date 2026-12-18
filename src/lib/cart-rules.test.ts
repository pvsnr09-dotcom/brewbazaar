import { describe, expect, it } from "vitest";
import {
  addToCartSchema,
  cartSubtotalPaise,
  grindIssue,
  lineProblem,
  lineProblemMessage,
  quantityIssue,
  quantityMessage,
  updateCartItemSchema,
} from "./cart-rules";

describe("grindIssue", () => {
  it("requires a grind for coffee", () => {
    expect(grindIssue("COFFEE", null)).toBe("grind_required");
    expect(grindIssue("COFFEE", undefined)).toBe("grind_required");
    expect(grindIssue("COFFEE", "ESPRESSO")).toBeNull();
  });

  it("forbids a grind for tea", () => {
    expect(grindIssue("TEA", "FILTER")).toBe("grind_not_allowed");
    expect(grindIssue("TEA", null)).toBeNull();
  });
});

describe("quantityIssue", () => {
  it("allows 1..stock", () => {
    expect(quantityIssue(1, 5)).toBeNull();
    expect(quantityIssue(5, 5)).toBeNull();
  });

  it("rejects zero, negatives and fractions", () => {
    expect(quantityIssue(0, 5)).toBe("invalid_quantity");
    expect(quantityIssue(-1, 5)).toBe("invalid_quantity");
    expect(quantityIssue(1.5, 5)).toBe("invalid_quantity");
  });

  it("rejects more than the stock, and anything when out of stock", () => {
    expect(quantityIssue(6, 5)).toBe("exceeds_stock");
    expect(quantityIssue(1, 0)).toBe("out_of_stock");
  });

  it("explains the stock limit, counting what's already in the cart", () => {
    expect(quantityMessage("exceeds_stock", 3)).toBe("Only 3 left.");
    expect(quantityMessage("exceeds_stock", 3, 2)).toBe(
      "Only 3 left, and you already have 2 in your cart.",
    );
  });
});

describe("lineProblem", () => {
  it("flags hidden products, sold-out packs and stock below the cart quantity", () => {
    expect(lineProblem({ isActive: false, quantity: 1, stock: 9 })).toEqual({
      kind: "unavailable",
    });
    expect(lineProblem({ isActive: true, quantity: 1, stock: 0 })).toEqual({
      kind: "out_of_stock",
    });
    expect(lineProblem({ isActive: true, quantity: 4, stock: 2 })).toEqual({
      kind: "low_stock",
      available: 2,
    });
    expect(lineProblem({ isActive: true, quantity: 2, stock: 2 })).toBeNull();
    expect(lineProblemMessage({ kind: "low_stock", available: 2 })).toContain(
      "Only 2 left",
    );
  });
});

describe("cartSubtotalPaise", () => {
  it("sums unit price × quantity in integer paise", () => {
    expect(cartSubtotalPaise([])).toBe(0);
    expect(
      cartSubtotalPaise([
        { unitPricePaise: 34900, quantity: 2 },
        { unitPricePaise: 64900, quantity: 1 },
      ]),
    ).toBe(134700);
  });
});

describe("addToCartSchema", () => {
  const variantId = "cmabc123def456ghi789jkl0";

  it("defaults quantity to 1 and grind to null", () => {
    expect(addToCartSchema.parse({ variantId })).toEqual({
      variantId,
      grind: null,
      quantity: 1,
    });
  });

  it.each([
    ["variantId", { variantId: "" }],
    ["variantId", { variantId: "../etc" }],
    ["grind", { variantId, grind: "FRENCH_PRESS" }],
    ["quantity", { variantId, quantity: 0 }],
    ["quantity", { variantId, quantity: 1.5 }],
    ["quantity", { variantId, quantity: 100 }],
    ["quantity", { variantId, quantity: "2" }],
  ])("rejects a bad %s", (field, body) => {
    const result = addToCartSchema.safeParse(body);
    expect(result.error?.issues[0]?.path).toEqual([field]);
  });

  it("ignores a price sent by the client", () => {
    expect(
      addToCartSchema.parse({ variantId, pricePaise: 1 }),
    ).not.toHaveProperty("pricePaise");
  });

  it("validates PATCH quantities", () => {
    expect(updateCartItemSchema.safeParse({ quantity: 3 }).success).toBe(true);
    expect(updateCartItemSchema.safeParse({ quantity: 0 }).success).toBe(false);
    expect(updateCartItemSchema.safeParse({}).success).toBe(false);
  });
});
