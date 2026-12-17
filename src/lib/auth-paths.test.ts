import { describe, expect, it } from "vitest";
import { loginPathFor, protectedArea, safeNextPath } from "./auth-paths";

describe("protectedArea", () => {
  it.each([
    ["/cart", "user"],
    ["/checkout", "user"],
    ["/orders", "user"],
    ["/orders/abc123", "user"],
    ["/account", "user"],
    ["/account/", "user"],
    ["/admin", "admin"],
    ["/admin/products/new", "admin"],
  ] as const)("%s needs a %s login", (path, area) => {
    expect(protectedArea(path)).toBe(area);
  });

  it.each([
    "/",
    "/products",
    "/products/assam-ctc",
    "/login",
    "/signup",
    "/cartography",
    "/administrator",
    "/api/admin/summary",
  ])("%s is public to the proxy", (path) => {
    expect(protectedArea(path)).toBeNull();
  });
});

describe("safeNextPath", () => {
  it.each(["/account", "/orders?page=2", "/products/assam-ctc#brew"])(
    "keeps a local path: %s",
    (path) => {
      expect(safeNextPath(path)).toBe(path);
    },
  );

  it.each([
    ["absolute URL", "https://evil.example/steal"],
    ["protocol-relative", "//evil.example"],
    ["backslash trick", "/\\evil.example"],
    ["embedded backslash", "/foo\\bar"],
    ["control character", "/account\n"],
    ["javascript URL", "javascript:alert(1)"],
    ["relative without slash", "account"],
    ["empty", ""],
    ["not a string", 42],
    ["too long", `/${"a".repeat(600)}`],
  ])("falls back for %s", (_, value) => {
    expect(safeNextPath(value)).toBe("/account");
  });

  it("uses the given fallback", () => {
    expect(safeNextPath(undefined, "/")).toBe("/");
  });
});

describe("loginPathFor", () => {
  it("encodes the return path", () => {
    expect(loginPathFor("/orders?page=2")).toBe(
      "/login?next=%2Forders%3Fpage%3D2",
    );
  });

  it("never encodes an external return target", () => {
    expect(loginPathFor("//evil.example")).toBe("/login?next=%2Faccount");
  });
});
