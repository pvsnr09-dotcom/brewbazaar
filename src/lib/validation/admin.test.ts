import { describe, expect, it } from "vitest";
import {
  adminOrdersQuerySchema,
  adminProductsQuerySchema,
  visibilitySchema,
} from "./admin";

describe("admin query params", () => {
  it("keeps valid filters", () => {
    expect(
      adminProductsQuerySchema.parse({ q: " Assam ", type: "TEA" }),
    ).toEqual({ q: "Assam", type: "TEA" });
    expect(adminOrdersQuerySchema.parse({ status: "PAID", page: "2" })).toEqual(
      {
        status: "PAID",
        page: 2,
      },
    );
  });

  it("drops bad values instead of failing", () => {
    expect(
      adminProductsQuerySchema.parse({ q: "<script>", type: "JUICE" }),
    ).toEqual({ q: undefined, type: undefined });
    expect(
      adminOrdersQuerySchema.parse({ status: "SHIPPED", page: "-1" }),
    ).toEqual({ status: undefined, page: 1 });
    expect(
      adminProductsQuerySchema.parse({ q: "x".repeat(61) }).q,
    ).toBeUndefined();
  });

  it("takes the first of repeated params", () => {
    expect(
      adminProductsQuerySchema.parse({ type: ["COFFEE", "TEA"] }).type,
    ).toBe("COFFEE");
  });
});

describe("visibility body", () => {
  it("accepts booleans only", () => {
    expect(visibilitySchema.safeParse({ active: false }).success).toBe(true);
    expect(visibilitySchema.safeParse({ active: "false" }).success).toBe(false);
    expect(visibilitySchema.safeParse({}).success).toBe(false);
  });
});
