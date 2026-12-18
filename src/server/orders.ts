import { db } from "@/lib/db";
import type { FulfilmentValue } from "@/lib/fulfilment";
import type { GrindValue, OrderStatusValue } from "@/lib/labels";

/**
 * Order history. Every read is scoped to the owner's user id: another user's order (or an id
 * that doesn't exist) is simply not found, and the two cases look the same.
 * Lines render from their snapshots, so history survives products being edited or deleted.
 */

export type OrderSummary = {
  id: string;
  createdAt: Date;
  status: OrderStatusValue;
  totalPaise: number;
  itemCount: number;
};

export type OrderLine = {
  id: string;
  productName: string;
  sizeGrams: number;
  grind: GrindValue | null;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  /** The product page, if the product still exists and is visible. */
  productSlug: string | null;
};

export type OrderDetail = Omit<OrderSummary, "itemCount"> & {
  itemCount: number;
  paymentRef: string | null;
  fulfilmentStatus: FulfilmentValue;
  couponCode: string | null;
  discountPaise: number;
  courierName: string | null;
  trackingNumber: string | null;
  statusEvents: { status: FulfilmentValue; at: Date }[];
  address: {
    fullName: string;
    phone: string;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    pincode: string;
  };
  lines: OrderLine[];
};

/** A cuid-shaped id; anything else can't be an order, so it's rejected before any query. */
export function isOrderId(value: string): boolean {
  return /^[a-z0-9]{20,40}$/.test(value);
}

export async function getOrdersForUser(
  userId: string,
): Promise<OrderSummary[]> {
  const orders = await db.order.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      createdAt: true,
      status: true,
      totalPaise: true,
      items: { select: { quantity: true } },
    },
  });
  return orders.map(({ items, ...order }) => ({
    ...order,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
  }));
}

export async function getOrderForUser(
  userId: string,
  orderId: string,
): Promise<OrderDetail | null> {
  if (!isOrderId(orderId)) return null;
  const order = await db.order.findFirst({
    where: { id: orderId, userId },
    select: {
      id: true,
      createdAt: true,
      status: true,
      totalPaise: true,
      paymentRef: true,
      fulfilmentStatus: true,
      couponCode: true,
      discountPaise: true,
      courierName: true,
      trackingNumber: true,
      statusEvents: {
        orderBy: [{ at: "asc" }, { id: "asc" }],
        select: { status: true, at: true },
      },
      fullName: true,
      phone: true,
      line1: true,
      line2: true,
      city: true,
      state: true,
      pincode: true,
      items: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          productName: true,
          sizeGrams: true,
          grind: true,
          unitPricePaise: true,
          quantity: true,
          variant: {
            select: { product: { select: { slug: true, isActive: true } } },
          },
        },
      },
    },
  });
  if (!order) return null;

  const {
    items,
    fullName,
    phone,
    line1,
    line2,
    city,
    state,
    pincode,
    ...rest
  } = order;
  const lines = items.map(({ variant, ...item }) => ({
    ...item,
    lineTotalPaise: item.unitPricePaise * item.quantity,
    productSlug: variant?.product.isActive ? variant.product.slug : null,
  }));
  return {
    ...rest,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    address: { fullName, phone, line1, line2, city, state, pincode },
    lines,
  };
}

/** Cheap ownership check for the proxy (one indexed lookup). */
export async function isOrderOwnedBy(
  userId: string,
  orderId: string,
): Promise<boolean> {
  if (!isOrderId(orderId)) return false;
  const order = await db.order.findFirst({
    where: { id: orderId, userId },
    select: { id: true },
  });
  return order !== null;
}
