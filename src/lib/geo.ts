import { z } from "zod";
import { INDIAN_STATES } from "@/lib/india";

/** Coordinates are rounded to 3 decimals (about 110 m) before they leave the browser's request:
 *  enough for a city and pincode, not enough to pin down a house, and it makes the cache useful. */
export const COORD_DECIMALS = 3;

export function roundCoord(value: number): number {
  const factor = 10 ** COORD_DECIMALS;
  return Math.round(value * factor) / factor;
}

const coordinate = (min: number, max: number, label: string) =>
  z
    .number({ error: `Send a numeric ${label}.` }) // z.number() rejects NaN and Infinity
    .min(min, `The ${label} must be between ${min} and ${max}.`)
    .max(max, `The ${label} must be between ${min} and ${max}.`)
    .transform(roundCoord);

/** Query string of GET /api/geo/reverse. Empty strings are rejected first (Number("") is 0). */
export const geoQuerySchema = z.object({
  lat: z
    .string({ error: "Send lat and lon." })
    .trim()
    .min(1, "Send lat and lon.")
    .transform(Number)
    .pipe(coordinate(-90, 90, "latitude")),
  lon: z
    .string({ error: "Send lat and lon." })
    .trim()
    .min(1, "Send lat and lon.")
    .transform(Number)
    .pipe(coordinate(-180, 180, "longitude")),
});

export type IndianState = (typeof INDIAN_STATES)[number];

/** What the address form gets back. Any field can be missing; the form fills only what it has. */
export type GeoAddress = {
  city: string | null;
  pincode: string | null;
  state: IndianState | null;
};

const PINCODE = /^[1-9]\d{5}$/;

/** Names Nominatim (OpenStreetMap) uses that differ from the list in the address form. */
const STATE_ALIASES: Record<string, IndianState> = {
  "national capital territory of delhi": "Delhi",
  "nct of delhi": "Delhi",
  orissa: "Odisha",
  pondicherry: "Puducherry",
  "jammu & kashmir": "Jammu and Kashmir",
  "andaman & nicobar islands": "Andaman and Nicobar Islands",
  "dadra and nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
  "daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
};

export function matchIndianState(name: string | undefined): IndianState | null {
  if (!name) return null;
  const key = name.trim().toLowerCase();
  const exact = INDIAN_STATES.find((state) => state.toLowerCase() === key);
  return exact ?? STATE_ALIASES[key] ?? null;
}

/** A 6-digit Indian pincode from Nominatim's postcode ("560 001" → "560001"), or null. */
export function normalisePincode(postcode: string | undefined): string | null {
  if (!postcode) return null;
  const digits = postcode.replace(/\s/g, "");
  return PINCODE.test(digits) ? digits : null;
}

const text = z.string().trim().min(1).max(120).optional().catch(undefined);

/** The part of Nominatim's /reverse JSON we read. Unknown fields are ignored. */
const nominatimSchema = z.object({
  address: z
    .object({
      city: text,
      town: text,
      village: text,
      county: text,
      state_district: text,
      state: text,
      postcode: text,
      country_code: text,
    })
    .optional(),
});

/**
 * Maps a Nominatim reverse-geocoding reply to city, pincode and state. The city falls back
 * city → town → village → county. A postcode that isn't a 6-digit Indian pincode is dropped, and
 * so is a state that isn't in the form's list. Returns null when the reply isn't usable at all.
 */
export function mapNominatim(body: unknown): GeoAddress | null {
  const parsed = nominatimSchema.safeParse(body);
  if (!parsed.success || !parsed.data.address) return null;
  const address = parsed.data.address;
  const inIndia = !address.country_code || address.country_code === "in";
  const city =
    address.city ?? address.town ?? address.village ?? address.county ?? null;
  return {
    city: city ? city.slice(0, 60) : null,
    pincode: inIndia ? normalisePincode(address.postcode) : null,
    state: inIndia ? matchIndianState(address.state) : null,
  };
}
