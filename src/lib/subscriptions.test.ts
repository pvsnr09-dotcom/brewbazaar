import { describe, expect, it } from "vitest";
import {
  addMonth,
  addMonths,
  MAX_SUBSCRIPTION_QUANTITY,
  monthKey,
  nextRunAfter,
  subscribeSchema,
  subscriptionIdSchema,
  subscriptionOrderKey,
} from "./subscriptions";

const utc = (iso: string) => new Date(`${iso}Z`);

describe("addMonth", () => {
  it("moves to the same day next month, keeping the time", () => {
    expect(addMonth(utc("2027-03-15T09:30:00.000")).toISOString()).toBe(
      "2027-04-15T09:30:00.000Z",
    );
  });

  it("clamps Jan 31 to Feb 28", () => {
    expect(addMonth(utc("2027-01-31T10:00:00.000")).toISOString()).toBe(
      "2027-02-28T10:00:00.000Z",
    );
  });

  it("clamps Jan 31 to Feb 29 in a leap year", () => {
    expect(addMonth(utc("2028-01-31T10:00:00.000")).toISOString()).toBe(
      "2028-02-29T10:00:00.000Z",
    );
  });

  it("clamps the 31st to the 30th in a 30-day month", () => {
    expect(addMonth(utc("2027-03-31T00:00:00.000")).toISOString()).toBe(
      "2027-04-30T00:00:00.000Z",
    );
  });

  it("rolls December over into January of the next year", () => {
    expect(addMonth(utc("2026-12-18T08:00:00.000")).toISOString()).toBe(
      "2027-01-18T08:00:00.000Z",
    );
  });

  it("adds several months at once", () => {
    expect(addMonths(utc("2027-01-31T00:00:00.000"), 13).toISOString()).toBe(
      "2028-02-29T00:00:00.000Z",
    );
  });
});

describe("nextRunAfter", () => {
  const anchor = utc("2027-01-31T10:00:00.000");

  it("is one month after the start when it's run on the start day", () => {
    expect(nextRunAfter(anchor, anchor).toISOString()).toBe(
      "2027-02-28T10:00:00.000Z",
    );
  });

  it("keeps the original day (no drift): after Feb 28 comes Mar 31", () => {
    expect(
      nextRunAfter(anchor, utc("2027-02-28T10:00:00.000")).toISOString(),
    ).toBe("2027-03-31T10:00:00.000Z");
  });

  it("skips months the cron missed instead of ordering them all", () => {
    expect(
      nextRunAfter(anchor, utc("2027-06-02T00:00:00.000")).toISOString(),
    ).toBe("2027-06-30T10:00:00.000Z");
  });
});

describe("order keys", () => {
  it("formats the month in UTC with two digits", () => {
    expect(monthKey(utc("2027-03-01T00:00:00.000"))).toBe("2027-03");
    expect(monthKey(utc("2027-11-30T23:59:59.000"))).toBe("2027-11");
  });

  it("is sub:<id>:<YYYY-MM>", () => {
    expect(
      subscriptionOrderKey("cabc123", utc("2027-02-28T10:00:00.000")),
    ).toBe("sub:cabc123:2027-02");
  });

  it("gives a different key every month of a clamped schedule", () => {
    const anchor = utc("2027-01-31T10:00:00.000");
    const keys = Array.from({ length: 24 }, (_, i) =>
      monthKey(addMonths(anchor, i)),
    );
    expect(new Set(keys).size).toBe(24);
  });
});

describe("subscribeSchema", () => {
  const now = () => utc("2026-12-18T00:00:00.000");
  const valid = {
    variantId: "cmabcdefghij123",
    grind: "FILTER",
    quantity: 2,
    fullName: "Asha Rao",
    phone: "+91 98765 43210",
    line1: "12 MG Road",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
    cardNumber: "4242 4242 4242 4242",
    expiry: "12/30",
    cvc: "123",
  };

  it("accepts a valid request and normalises the phone", () => {
    const parsed = subscribeSchema(now).parse(valid);
    expect(parsed.phone).toBe("9876543210");
    expect(parsed.quantity).toBe(2);
  });

  it("defaults to one pack and no grind", () => {
    const parsed = subscribeSchema(now).parse({
      ...valid,
      grind: undefined,
      quantity: undefined,
    });
    expect(parsed.quantity).toBe(1);
    expect(parsed.grind).toBeNull();
  });

  it.each([
    ["quantity 0", { quantity: 0 }, "quantity"],
    [
      `quantity ${MAX_SUBSCRIPTION_QUANTITY + 1}`,
      { quantity: MAX_SUBSCRIPTION_QUANTITY + 1 },
      "quantity",
    ],
    ["a fractional quantity", { quantity: 1.5 }, "quantity"],
    ["an unknown grind", { grind: "TURKISH" }, "grind"],
    ["a malformed pack id", { variantId: "../etc" }, "variantId"],
    ["a bad pincode", { pincode: "012345" }, "pincode"],
    ["a bad phone", { phone: "12345" }, "phone"],
    ["an expired card", { expiry: "01/20" }, "expiry"],
  ])("rejects %s", (_label, patch, field) => {
    const result = subscribeSchema(now).safeParse({ ...valid, ...patch });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toContain(field);
  });

  it("rejects a malformed subscription id", () => {
    expect(subscriptionIdSchema.safeParse("x' OR 1=1").success).toBe(false);
    expect(subscriptionIdSchema.safeParse("cmabcdefghij123").success).toBe(
      true,
    );
  });
});
