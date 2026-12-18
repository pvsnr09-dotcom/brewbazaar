import { describe, expect, it } from "vitest";
import {
  geoQuerySchema,
  mapNominatim,
  matchIndianState,
  normalisePincode,
  roundCoord,
} from "./geo";

const bengaluru = {
  place_id: 1,
  display_name: "MG Road, Bengaluru, Karnataka, 560001, India",
  address: {
    road: "MG Road",
    city: "Bengaluru",
    state_district: "Bangalore Urban",
    state: "Karnataka",
    postcode: "560001",
    country: "India",
    country_code: "in",
  },
};

describe("mapNominatim", () => {
  it("maps city, a 6-digit pincode and the state", () => {
    expect(mapNominatim(bengaluru)).toEqual({
      city: "Bengaluru",
      pincode: "560001",
      state: "Karnataka",
    });
  });

  it("returns the city with a null pincode when there is no postcode", () => {
    const address: Record<string, string> = { ...bengaluru.address };
    delete address.postcode;
    expect(mapNominatim({ address })).toEqual({
      city: "Bengaluru",
      pincode: null,
      state: "Karnataka",
    });
  });

  it("falls back city → town → village → county", () => {
    const base = { state: "Kerala", postcode: "685612", country_code: "in" };
    expect(mapNominatim({ address: { ...base, town: "Munnar" } })?.city).toBe(
      "Munnar",
    );
    expect(
      mapNominatim({
        address: { ...base, village: "Kovilur", county: "Idukki" },
      })?.city,
    ).toBe("Kovilur");
    expect(mapNominatim({ address: { ...base, county: "Idukki" } })?.city).toBe(
      "Idukki",
    );
    expect(
      mapNominatim({ address: { ...base, city: "Kochi", town: "Munnar" } })
        ?.city,
    ).toBe("Kochi");
  });

  it("returns a null city when the reply has none", () => {
    expect(
      mapNominatim({ address: { state: "Goa", country_code: "in" } }),
    ).toEqual({ city: null, pincode: null, state: "Goa" });
  });

  it("drops postcodes that are not 6-digit Indian pincodes", () => {
    const at = (postcode: string) =>
      mapNominatim({ address: { city: "X", postcode, country_code: "in" } })
        ?.pincode;
    expect(at("560 001")).toBe("560001");
    expect(at("56001")).toBeNull();
    expect(at("0560001")).toBeNull();
    expect(at("012345")).toBeNull();
    expect(at("SW1A 1AA")).toBeNull();
  });

  it("does not fill a pincode or state outside India", () => {
    expect(
      mapNominatim({
        address: {
          city: "London",
          state: "England",
          postcode: "110001",
          country_code: "gb",
        },
      }),
    ).toEqual({ city: "London", pincode: null, state: null });
  });

  it("returns null for an error reply or junk", () => {
    expect(mapNominatim({ error: "Unable to geocode" })).toBeNull();
    expect(mapNominatim(null)).toBeNull();
    expect(mapNominatim("not json")).toBeNull();
    expect(mapNominatim({ address: "nope" })).toBeNull();
  });

  it("ignores wrongly typed fields instead of failing", () => {
    expect(
      mapNominatim({
        address: {
          city: 42,
          town: "Ooty",
          postcode: 643001,
          state: "Tamil Nadu",
        },
      }),
    ).toEqual({ city: "Ooty", pincode: null, state: "Tamil Nadu" });
  });
});

describe("matchIndianState / normalisePincode", () => {
  it("matches the form's states, case-insensitively, plus OSM aliases", () => {
    expect(matchIndianState("karnataka")).toBe("Karnataka");
    expect(matchIndianState("National Capital Territory of Delhi")).toBe(
      "Delhi",
    );
    expect(matchIndianState("Orissa")).toBe("Odisha");
    expect(matchIndianState("Atlantis")).toBeNull();
    expect(matchIndianState(undefined)).toBeNull();
  });

  it("normalises pincodes", () => {
    expect(normalisePincode("400 001")).toBe("400001");
    expect(normalisePincode("4000")).toBeNull();
    expect(normalisePincode(undefined)).toBeNull();
  });
});

describe("geoQuerySchema", () => {
  it("accepts coordinates and rounds them to 3 decimals", () => {
    expect(
      geoQuerySchema.parse({ lat: "12.971598", lon: "77.594566" }),
    ).toEqual({ lat: 12.972, lon: 77.595 });
    expect(roundCoord(-0.0004)).toBe(-0);
  });

  it.each([
    [{ lat: "91", lon: "0" }],
    [{ lat: "-90.5", lon: "0" }],
    [{ lat: "0", lon: "180.1" }],
    [{ lat: "0", lon: "-181" }],
    [{ lat: "abc", lon: "77" }],
    [{ lat: "", lon: "77" }],
    [{ lat: "12" }],
    [{ lat: "NaN", lon: "77" }],
    [{ lat: "Infinity", lon: "77" }],
  ])("rejects %o", (query) => {
    expect(geoQuerySchema.safeParse(query).success).toBe(false);
  });
});
