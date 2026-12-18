import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { originCountries } from "@/lib/origin";
import { SESSION_COOKIE, createSession } from "@/server/auth/session";

/** Shared helpers for integration tests (Phase 5 on). Everything they create is clearly marked:
 *  users are it+…@example.test, products have the slug prefix "it-". */

export const testEmail = () => `it+${randomUUID().slice(0, 12)}@example.test`;

/** A user created directly in the DB, with a session token for the cookie. */
export async function newUser(role: Role = "USER") {
  const email = testEmail();
  const user = await db.user.create({
    data: { email, passwordHash: "not-used", role },
    select: { id: true },
  });
  const { token } = await createSession(user.id);
  return { id: user.id, email, token };
}

type Handler = (
  request: NextRequest,
  ctx: { params: Promise<Record<string, string>> },
) => Promise<Response>;

/** Calls a route handler like Next.js would, with an optional session cookie. */
export async function call(
  handler: unknown,
  route: string,
  {
    method = "GET",
    body,
    token,
    origin,
    params = {},
    headers: extraHeaders = {},
  }: {
    method?: string;
    body?: unknown;
    token?: string;
    origin?: string;
    params?: Record<string, string>;
    headers?: Record<string, string>;
  } = {},
) {
  const headers: Record<string, string> = {
    host: "localhost",
    ...extraHeaders,
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.cookie = `${SESSION_COOKIE}=${token}`;
  if (origin) headers.origin = origin;
  const request = new NextRequest(`http://localhost${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await (handler as Handler)(request, {
    params: Promise.resolve(params),
  });
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  return { status: response.status, text, json, headers: response.headers };
}

export type TestProduct = {
  id: string;
  slug: string;
  name: string;
  small: string;
  large: string;
};

/** A test product (prefix "it-") with both packs. */
export async function createTestProduct(
  slug: string,
  {
    type = "COFFEE",
    stock = { small: 20, large: 20 },
    isActive = true,
    tasteNotes = ["nutty", "caramel"],
    roastLevel,
    prices = { small: 34900, large: 79900 },
  }: {
    type?: "TEA" | "COFFEE";
    stock?: { small: number; large: number };
    isActive?: boolean;
    tasteNotes?: string[];
    roastLevel?: "LIGHT" | "MEDIUM" | "MEDIUM_DARK" | "DARK";
    prices?: { small: number; large: number };
  } = {},
): Promise<TestProduct> {
  if (!slug.startsWith("it-")) throw new Error("Test product slugs start it-");
  const origin = "India, Integration Test Estate";
  const product = await db.product.create({
    data: {
      slug,
      name: `IT ${slug}`,
      type,
      roastLevel: type === "COFFEE" ? (roastLevel ?? "MEDIUM") : null,
      origin,
      originCountries: originCountries(origin),
      description: "Integration-test product.",
      tasteNotes,
      imageUrl: "/products/chikmagalur.svg",
      brewWaterMl: 250,
      brewTempC: type === "TEA" ? 90 : 93,
      brewTimeSec: 240,
      isActive,
      variants: {
        create: [
          {
            sizeGrams: 100,
            pricePaise: prices.small,
            minPricePaise: Math.ceil(prices.small / 2),
            stock: stock.small,
          },
          {
            sizeGrams: 250,
            pricePaise: prices.large,
            minPricePaise: Math.ceil(prices.large / 2),
            stock: stock.large,
          },
        ],
      },
    },
    select: {
      id: true,
      slug: true,
      name: true,
      variants: { select: { id: true, sizeGrams: true } },
    },
  });
  const pack = (size: number) =>
    product.variants.find((v) => v.sizeGrams === size)!.id;
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    small: pack(100),
    large: pack(250),
  };
}

/** A PAID order for a user, created directly (no stock change). */
export async function createPaidOrder(
  userId: string,
  variantId: string,
  productName: string,
  {
    grind = null,
  }: { grind?: "WHOLE_BEAN" | "FILTER" | "ESPRESSO" | null } = {},
) {
  return db.order.create({
    data: {
      userId,
      status: "PAID",
      totalPaise: 34900,
      fullName: "IT Buyer",
      phone: "9876543210",
      line1: "1 Test Street",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
      paymentRef: "mock_ok_integration",
      idempotencyKey: randomUUID(),
      items: {
        create: [
          {
            variantId,
            productName,
            sizeGrams: 100,
            grind,
            unitPricePaise: 34900,
            quantity: 1,
          },
        ],
      },
    },
    select: { id: true },
  });
}
