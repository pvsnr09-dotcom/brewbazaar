import { describe, expect, it } from "vitest";
import {
  cardSchema,
  isExpiryInFuture,
  mockCharge,
  mockPaymentRef,
  normaliseCardNumber,
  parseExpiry,
  TEST_CARDS,
} from "./payment";

const NOW = new Date("2026-12-18T10:00:00+05:30");
const schema = cardSchema(() => NOW);
const valid = {
  cardNumber: "4242 4242 4242 4242",
  expiry: "12/28",
  cvc: "123",
};

describe("mockCharge", () => {
  it("approves 4242 4242 4242 4242, with or without spaces and dashes", () => {
    expect(mockCharge("4242424242424242")).toBe("approved");
    expect(mockCharge("4242 4242 4242 4242")).toBe("approved");
    expect(mockCharge("4242-4242-4242-4242")).toBe("approved");
  });

  it("declines 4000 0000 0000 0002", () => {
    expect(mockCharge("4000 0000 0000 0002")).toBe("declined");
  });

  it("rejects every other number as not a test card", () => {
    for (const number of [
      "4111111111111111",
      "5555555555554444",
      "4242424242424241",
      "",
      "abc",
    ])
      expect(mockCharge(number)).toBe("not_test_card");
  });

  it("exposes exactly the two documented test cards", () => {
    expect(TEST_CARDS).toEqual({
      approve: "4242424242424242",
      decline: "4000000000000002",
    });
  });
});

describe("expiry", () => {
  it("parses MM/YY", () => {
    expect(parseExpiry("07/29")).toEqual({ month: 7, year: 2029 });
    expect(parseExpiry(" 07 / 29 ")).toEqual({ month: 7, year: 2029 });
  });

  it("rejects bad formats and months", () => {
    for (const value of [
      "13/29",
      "00/29",
      "7/29",
      "07/2029",
      "0729",
      "ab/cd",
      "",
    ])
      expect(parseExpiry(value)).toBeNull();
  });

  it("is valid through the end of the expiry month", () => {
    expect(isExpiryInFuture("12/26", NOW)).toBe(true); // this month
    expect(isExpiryInFuture("01/27", NOW)).toBe(true);
    expect(isExpiryInFuture("11/26", NOW)).toBe(false); // last month
    expect(isExpiryInFuture("12/25", NOW)).toBe(false);
  });
});

describe("cardSchema", () => {
  it("accepts a valid card and normalises the number", () => {
    const parsed = schema.parse(valid);
    expect(parsed.cardNumber).toBe("4242424242424242");
  });

  it.each([
    ["cardNumber", { cardNumber: "4242 4242" }],
    ["cardNumber", { cardNumber: "4242x4242x4242x4242" }],
    ["expiry", { expiry: "11/26" }],
    ["expiry", { expiry: "13/30" }],
    ["expiry", { expiry: "1230" }],
    ["cvc", { cvc: "12" }],
    ["cvc", { cvc: "12a" }],
  ])("rejects a bad %s", (field, override) => {
    const result = schema.safeParse({ ...valid, ...override });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([field]);
  });

  it("never echoes the card number in its error messages", () => {
    const result = schema.safeParse({ ...valid, cardNumber: "4242 4242 42" });
    expect(
      JSON.stringify(result.error?.issues.map((i) => i.message)),
    ).not.toContain("4242");
  });
});

describe("mockPaymentRef", () => {
  it("is a random mock_ reference that contains nothing from the card", () => {
    const a = mockPaymentRef("approved");
    const b = mockPaymentRef("approved");
    expect(a).toMatch(/^mock_ok_[0-9a-f]{20}$/);
    expect(a).not.toBe(b);
    expect(mockPaymentRef("declined")).toMatch(/^mock_declined_/);
    expect(normaliseCardNumber("4242 4242-4242 4242")).toBe("4242424242424242");
  });
});
