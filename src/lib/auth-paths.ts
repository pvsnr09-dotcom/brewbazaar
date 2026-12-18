/** Pure path rules shared by the proxy, pages and forms (no server imports, unit-testable). */

export type ProtectedArea = "user" | "admin";

const USER_AREAS = ["/cart", "/checkout", "/orders", "/account", "/subscribe"];
const ADMIN_AREA = "/admin";

function isUnder(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

/** Which kind of login a path needs: "user" (any account), "admin", or null (public). */
export function protectedArea(pathname: string): ProtectedArea | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (isUnder(path, ADMIN_AREA)) return "admin";
  if (USER_AREAS.some((base) => isUnder(path, base))) return "user";
  return null;
}

/**
 * Accepts only a same-site relative path to return to after login ("/account", "/orders?x=1").
 * Anything else (absolute URLs, protocol-relative "//host", backslashes, control characters,
 * very long values) falls back, so the login page can't be used as an open redirect.
 */
export function safeNextPath(value: unknown, fallback = "/account"): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512)
    return fallback;
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\")
  )
    return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
  return value;
}

/** "/login?next=<path>" for a page that needs a login. */
export function loginPathFor(pathWithQuery: string): string {
  return `/login?next=${encodeURIComponent(safeNextPath(pathWithQuery, "/account"))}`;
}
