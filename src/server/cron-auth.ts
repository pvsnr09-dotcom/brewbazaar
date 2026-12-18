import { timingSafeEqual } from "node:crypto";

/** `Authorization: Bearer <CRON_SECRET>`, compared in constant time. No secret set → never. */
export function isCronAuthorised(
  header: string | null,
  secret: string | undefined,
): boolean {
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
