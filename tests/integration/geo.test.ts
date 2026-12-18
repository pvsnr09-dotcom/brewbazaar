import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { GET as reverseRoute } from "@/app/api/geo/reverse/route";
import { db } from "@/lib/db";
import { LIMITS, rateLimitKey, recordAttempt } from "@/server/auth/rate-limit";
import { NOMINATIM_USER_AGENT } from "@/server/geo";
import { TEST_EMAIL_PATTERNS, deleteTestUsers } from "../support/test-db";
import { call, newUser } from "./helpers";

/** 7b: GET /api/geo/reverse with Nominatim mocked (global fetch replaced; no network). */

let user: Awaited<ReturnType<typeof newUser>>;
const fetchMock = vi.fn<typeof fetch>();

beforeAll(async () => {
  user = await newUser();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => fetchMock.mockReset());

afterAll(async () => {
  vi.unstubAllGlobals();
  await deleteTestUsers(db, TEST_EMAIL_PATTERNS.local);
});

/** A fresh IP per call site, so the per-IP limit of one test never affects another. */
const ip = () =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
/** Fresh coordinates inside India, so the in-process cache never answers for another test. */
let coordSeq = Math.floor(Math.random() * 500);
const coords = () => {
  coordSeq += 1;
  return { lat: (12 + coordSeq / 1000).toFixed(4), lon: "77.5946" };
};

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const bengaluru = {
  address: {
    city: "Bengaluru",
    state: "Karnataka",
    postcode: "560001",
    country_code: "in",
  },
};

function lookup(
  query: Record<string, string>,
  opts: { token?: string | null; ipAddress?: string } = {},
) {
  const qs = new URLSearchParams(query).toString();
  return call(reverseRoute, `/api/geo/reverse?${qs}`, {
    token: opts.token === null ? undefined : (opts.token ?? user.token),
    headers: { "x-forwarded-for": opts.ipAddress ?? ip() },
  });
}

describe("GET /api/geo/reverse", () => {
  it("success: sends BrewBazaar's User-Agent, rounded coordinates, and returns city, pincode and state", async () => {
    fetchMock.mockResolvedValueOnce(reply(bengaluru));
    const res = await lookup({ lat: "12.9715987", lon: "77.5945627" });

    expect(res.status).toBe(200);
    expect(res.json).toEqual({
      city: "Bengaluru",
      pincode: "560001",
      state: "Karnataka",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    const sent = new URL(String(url));
    expect(sent.origin + sent.pathname).toBe(
      "https://nominatim.openstreetmap.org/reverse",
    );
    expect(sent.searchParams.get("lat")).toBe("12.972");
    expect(sent.searchParams.get("lon")).toBe("77.595");
    expect(sent.searchParams.get("format")).toBe("jsonv2");
    expect(new Headers(init?.headers).get("user-agent")).toBe(
      NOMINATIM_USER_AGENT,
    );
    expect(NOMINATIM_USER_AGENT).toBe(
      "BrewBazaar/1.0 (+https://brewbazaar.vercel.app)",
    );
  });

  it("missing postcode: city and state come back, pincode is null", async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        address: { town: "Munnar", state: "Kerala", country_code: "in" },
      }),
    );
    const res = await lookup(coords());
    expect(res.status).toBe(200);
    expect(res.json).toEqual({
      city: "Munnar",
      pincode: null,
      state: "Kerala",
    });
  });

  it("upstream error: a 5xx, a network failure or junk JSON → 503 with a message", async () => {
    fetchMock.mockResolvedValueOnce(new Response("busy", { status: 503 }));
    const a = await lookup(coords());
    expect(a.status).toBe(503);
    expect(a.json.error).toBe("unavailable");
    expect(String(a.json.message)).toMatch(/type your address/i);

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await lookup(coords())).status).toBe(503);

    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 200 }));
    expect((await lookup(coords())).status).toBe(503);
  });

  it("a place with no address (Nominatim 'Unable to geocode') → 200 with all fields null", async () => {
    fetchMock.mockResolvedValueOnce(reply({ error: "Unable to geocode" }));
    const res = await lookup(coords());
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ city: null, pincode: null, state: null });
  });

  it.each([
    [{ lat: "91", lon: "77" }],
    [{ lat: "12", lon: "-200" }],
    [{ lat: "twelve", lon: "77" }],
    [{ lat: "12" }],
    [{}],
  ])("bad coordinates %o → 400, Nominatim not called", async (query) => {
    const res = await lookup(query);
    expect(res.status).toBe(400);
    expect(res.json.error).toBe("invalid_input");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("logged out → 401, Nominatim not called", async () => {
    const res = await lookup(coords(), { token: null });
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rate limit: after 20 lookups from one IP the next is 429 with Retry-After", async () => {
    const address = ip();
    const key = rateLimitKey("geo", "ip", address);
    for (let i = 0; i < LIMITS.geoLookupsPerIp.max; i += 1)
      await recordAttempt(key, LIMITS.geoLookupsPerIp);

    const res = await lookup(coords(), { ipAddress: address });
    expect(res.status).toBe(429);
    expect(res.json.error).toBe("rate_limited");
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
    await db.rateLimit.deleteMany({ where: { key } });
  });

  it("cache: the same rounded coordinates are looked up once", async () => {
    fetchMock.mockResolvedValue(reply(bengaluru));
    const at = coords();
    const first = await lookup(at);
    // 0.0001° away rounds to the same 3 decimals.
    const second = await lookup({
      lat: (Number(at.lat) + 0.0001).toFixed(4),
      lon: at.lon,
    });
    expect(first.json).toEqual(second.json);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throttle: two uncached lookups reach Nominatim at least ~1 s apart", async () => {
    const times: number[] = [];
    fetchMock.mockImplementation(async () => {
      times.push(Date.now());
      return reply(bengaluru);
    });
    await lookup(coords());
    await lookup(coords());
    expect(times).toHaveLength(2);
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(900);
  });
});
