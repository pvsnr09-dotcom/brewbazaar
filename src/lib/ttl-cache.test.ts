import { describe, expect, it } from "vitest";
import { createTtlCache } from "./ttl-cache";

function fakeClock(start = 1_000) {
  let time = start;
  return { now: () => time, advance: (ms: number) => (time += ms) };
}

describe("createTtlCache", () => {
  it("returns undefined for a key that was never set", () => {
    const cache = createTtlCache<boolean>({ ttlMs: 1_000, maxEntries: 10 });
    expect(cache.get("assam-ctc")).toBeUndefined();
  });

  it("returns a value until its time-to-live has passed", () => {
    const clock = fakeClock();
    const cache = createTtlCache<boolean>({
      ttlMs: 30_000,
      maxEntries: 10,
      now: clock.now,
    });
    cache.set("assam-ctc", true);
    clock.advance(29_999);
    expect(cache.get("assam-ctc")).toBe(true);
    clock.advance(1);
    expect(cache.get("assam-ctc")).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it("evicts the oldest entry when full", () => {
    const cache = createTtlCache<boolean>({ ttlMs: 30_000, maxEntries: 2 });
    cache.set("a", true);
    cache.set("b", true);
    cache.set("c", true);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe(true);
    expect(cache.get("c")).toBe(true);
    expect(cache.size).toBe(2);
  });

  it("refreshes the time-to-live when a key is set again", () => {
    const clock = fakeClock();
    const cache = createTtlCache<boolean>({
      ttlMs: 1_000,
      maxEntries: 10,
      now: clock.now,
    });
    cache.set("a", true);
    clock.advance(900);
    cache.set("a", true);
    clock.advance(900);
    expect(cache.get("a")).toBe(true);
  });
});
