import { createHmac, randomBytes } from "node:crypto";

const MIN_SECRET_LENGTH = 32;

/**
 * AUTH_SECRET keys the HMACs that turn session tokens into database ids and hash rate-limit
 * keys. Read lazily (never at import), so builds and unit tests don't need it.
 */
export function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `AUTH_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters.`,
    );
  }
  return secret;
}

/** HMAC-SHA256 of a value with AUTH_SECRET, as hex. */
export function hmac(value: string): string {
  return createHmac("sha256", authSecret()).update(value).digest("hex");
}

/** A new random session token: 32 bytes, base64url (43 characters). */
export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Cheap shape check so malformed cookies never reach the database. */
export function isWellFormedToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}
