import { describe, expect, it } from "vitest";
import {
  canCancel,
  FULFILMENT_STATUSES,
  nextFulfilment,
  previousFulfilment,
} from "@/lib/fulfilment";

describe("fulfilment flow", () => {
  it("moves forward one step at a time", () => {
    expect(nextFulfilment("PLACED")).toBe("PACKED");
    expect(nextFulfilment("PACKED")).toBe("SHIPPED");
    expect(nextFulfilment("SHIPPED")).toBe("OUT_FOR_DELIVERY");
    expect(nextFulfilment("OUT_FOR_DELIVERY")).toBe("DELIVERED");
    expect(nextFulfilment("DELIVERED")).toBeNull();
  });
  it("never moves a cancelled order, and nothing moves back to PLACED or to CANCELLED", () => {
    expect(nextFulfilment("CANCELLED")).toBeNull();
    expect(previousFulfilment("PLACED")).toBeNull();
    expect(previousFulfilment("CANCELLED")).toBeNull();
    expect(previousFulfilment("SHIPPED")).toBe("PACKED");
  });
  it("allows cancelling only while PLACED", () => {
    expect(FULFILMENT_STATUSES.filter(canCancel)).toEqual(["PLACED"]);
  });
});
