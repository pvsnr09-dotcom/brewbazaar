import { describe, expect, it } from "vitest";
import { productSlugFromPath } from "./product-path";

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
