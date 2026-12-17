import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

/** Same library and cost as the seed's admin user (PLAN.md: bcryptjs, cost 10). */
export const BCRYPT_COST = 10;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(
  password: string,
  passwordHash: string,
): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

let dummyHash: Promise<string> | undefined;

/**
 * A real cost-10 hash of a random value nobody knows, made once per process. Logging in with an
 * unknown email still runs one full bcrypt comparison against it, so the response takes as long
 * as a wrong password and the timing doesn't reveal which emails have accounts.
 */
export function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(24).toString("base64url"));
  return dummyHash;
}
