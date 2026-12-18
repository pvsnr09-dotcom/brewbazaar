import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { addressSchema, checkoutSchema, normalisePhone } from "./checkout";

const address = {
  fullName: "Asha Rao",
  phone: "+91 98765 43210",
  line1: "12 MG Road",
  line2: "",
  city: "Bengaluru",
  state: "Karnataka",
  pincode: "560001",
};

describe("normalisePhone", () => {
  it("accepts 10 digits, optionally with +91, spaces or dashes", () => {
    expect(normalisePhone("9876543210")).toBe("9876543210");
    expect(normalisePhone("+919876543210")).toBe("9876543210");
    expect(normalisePhone("+91 98765-43210")).toBe("9876543210");
  });

  it("rejects anything else", () => {
    for (const value of [
      "987654321",
      "98765432101",
      "+92 9876543210",
      "91 9876543210x",
      "phone",
      "",
    ])
      expect(normalisePhone(value)).toBeNull();
  });
});

describe("addressSchema", () => {
  it("accepts a valid address, trims it and drops an empty line 2", () => {
    const parsed = addressSchema.parse({ ...address, fullName: "  Asha Rao " });
    expect(parsed).toMatchObject({
      fullName: "Asha Rao",
      phone: "9876543210",
      line2: undefined,
    });
  });

  it.each([
    ["fullName", { fullName: " " }],
    ["fullName", { fullName: "x".repeat(81) }],
    ["phone", { phone: "12345" }],
    ["line1", { line1: "" }],
    ["line2", { line2: "x".repeat(121) }],
    ["city", { city: "" }],
    ["state", { state: "Atlantis" }],
    ["state", { state: "" }],
    ["pincode", { pincode: "56001" }],
    ["pincode", { pincode: "5600011" }],
    ["pincode", { pincode: "060001" }],
    ["pincode", { pincode: "56000a" }],
  ])("rejects a bad %s", (field, override) => {
    const result = addressSchema.safeParse({ ...address, ...override });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([field]);
  });

  it("rejects a missing field", () => {
    const result = addressSchema.safeParse({ ...address, city: undefined });
    expect(result.error?.issues[0]?.path).toEqual(["city"]);
  });
});

describe("checkoutSchema", () => {
  const now = () => new Date("2026-12-18T00:00:00Z");
  const body = {
    ...address,
    cardNumber: "4242 4242 4242 4242",
    expiry: "01/27",
    cvc: "123",
    idempotencyKey: randomUUID(),
  };

  it("accepts address + card + key", () => {
    expect(checkoutSchema(now).safeParse(body).success).toBe(true);
  });

  it("requires a UUID idempotency key", () => {
    for (const idempotencyKey of [undefined, "", "not-a-uuid", "1234"]) {
      const result = checkoutSchema(now).safeParse({ ...body, idempotencyKey });
      expect(result.error?.issues[0]?.path).toEqual(["idempotencyKey"]);
    }
  });

  it("ignores any price or total the client sends", () => {
    const parsed = checkoutSchema(now).parse({
      ...body,
      totalPaise: 1,
      pricePaise: 1,
    });
    expect(parsed).not.toHaveProperty("totalPaise");
    expect(parsed).not.toHaveProperty("pricePaise");
  });
});
