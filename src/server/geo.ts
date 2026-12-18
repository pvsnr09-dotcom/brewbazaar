import { mapNominatim, type GeoAddress } from "@/lib/geo";
import { createTtlCache } from "@/lib/ttl-cache";
import { recordAttempt } from "@/server/auth/rate-limit";

/**
 * Reverse geocoding through OpenStreetMap Nominatim, inside its usage policy
 * (https://operations.osmfoundation.org/policies/nominatim/):
 * - a User-Agent that identifies BrewBazaar;
 * - at most 1 request per second for the whole site. The slot is a row in the shared rate_limit
 *   table, so it holds across serverless instances, not only within one process;
 * - results are cached, so the same rounded coordinates aren't looked up twice.
 * The page shows the "© OpenStreetMap contributors" attribution next to the button.
 */
export const NOMINATIM_URL = "https://nominatim.openstreetmap.org/reverse";
export const NOMINATIM_USER_AGENT =
  "BrewBazaar/1.0 (+https://brewbazaar.vercel.app)";
const UPSTREAM_TIMEOUT_MS = 5_000;
const SLOT_KEY = "geo:nominatim:global";
const SLOT = { max: 1, windowSec: 1 };
const SLOT_RETRY_MS = 250;
const SLOT_MAX_WAIT_MS = 2_500;

export type GeoLookup =
  | { ok: true; address: GeoAddress; cached: boolean }
  | { ok: false; reason: "upstream" | "busy" };

const cache = createTtlCache<GeoAddress>({
  ttlMs: 24 * 60 * 60 * 1000,
  maxEntries: 2_000,
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits for the site-wide 1-per-second Nominatim slot. False if it isn't free within ~2.5 s. */
async function takeSlot(): Promise<boolean> {
  const started = Date.now();
  for (;;) {
    if ((await recordAttempt(SLOT_KEY, SLOT)) === 1) return true;
    if (Date.now() - started + SLOT_RETRY_MS > SLOT_MAX_WAIT_MS) return false;
    await sleep(SLOT_RETRY_MS);
  }
}

/** lat/lon must already be validated and rounded (geoQuerySchema). */
export async function reverseGeocode(
  lat: number,
  lon: number,
): Promise<GeoLookup> {
  const cacheKey = `${lat},${lon}`;
  const hit = cache.get(cacheKey);
  if (hit) return { ok: true, address: hit, cached: true };

  if (!(await takeSlot())) return { ok: false, reason: "busy" };

  const url = new URL(NOMINATIM_URL);
  url.search = new URLSearchParams({
    format: "jsonv2",
    lat: String(lat),
    lon: String(lon),
    zoom: "18",
    addressdetails: "1",
    "accept-language": "en",
  }).toString();

  let body: unknown;
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": NOMINATIM_USER_AGENT,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return { ok: false, reason: "upstream" };
    body = await response.json();
  } catch {
    return { ok: false, reason: "upstream" }; // network error, timeout or invalid JSON
  }

  const mapped = mapNominatim(body);
  // Nominatim answers 200 {"error":"Unable to geocode"} for places with no address (e.g. the sea).
  const noAddress =
    body !== null && typeof body === "object" && "error" in body;
  if (!mapped && !noAddress) return { ok: false, reason: "upstream" };
  const address = mapped ?? { city: null, pincode: null, state: null };
  cache.set(cacheKey, address);
  return { ok: true, address, cached: false };
}
