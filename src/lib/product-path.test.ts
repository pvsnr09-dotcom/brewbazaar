import { describe, expect, it } from "vitest";
import {
  isCheckoutPath,
  orderIdFromPath,
  productSlugFromPath,
} from "./product-path";

describe("productSlugFromPath", () => {
  it.each([
    ["/products/assam-ctc", "assam-ctc"],
    ["/products/kenya-aa/", "kenya-aa"],
    ["/products/house-espresso-blend", "house-espresso-blend"],
  ])("accepts a valid slug: %s", (path, slug) => {
    expect(productSlugFromPath(path)).toBe(slug);
  });

  it.each([
    ["uppercase", "/products/Assam-CTC"],
    ["spaces (encoded)", "/products/bad%20slug"],
    ["spaces (raw)", "/products/bad slug"],
    ["dotted path (static file)", "/products/assam-ctc.svg"],
    ["nested path", "/products/assam-ctc/reviews"],
    ["double hyphen", "/products/assam--ctc"],
    ["leading hyphen", "/products/-assam"],
    ["the list page itself", "/products"],
    ["another section", "/cart/assam-ctc"],
  ])("rejects %s", (_, path) => {
    expect(productSlugFromPath(path)).toBeNull();
  });
});

describe("orderIdFromPath", () => {
  it("returns the id for /orders/<id>", () => {
    expect(orderIdFromPath("/orders/cmabc123")).toBe("cmabc123");
    expect(orderIdFromPath("/orders/cmabc123/")).toBe("cmabc123");
  });

  it("returns null for the list and nested paths", () => {
    expect(orderIdFromPath("/orders")).toBeNull();
    expect(orderIdFromPath("/orders/")).toBeNull();
    expect(orderIdFromPath("/orders/a/b")).toBeNull();
    expect(orderIdFromPath("/products/a")).toBeNull();
  });
});

describe("isCheckoutPath", () => {
  it("matches only the checkout page", () => {
    expect(isCheckoutPath("/checkout")).toBe(true);
    expect(isCheckoutPath("/checkout/")).toBe(true);
    expect(isCheckoutPath("/checkout/x")).toBe(false);
    expect(isCheckoutPath("/cart")).toBe(false);
  });
});
