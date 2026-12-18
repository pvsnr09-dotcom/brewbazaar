import type { OrderStatus } from "@prisma/client";
import { db } from "@/lib/db";
import type { GrindValue } from "@/lib/labels";

/** Orders per page on /admin/orders. */
export const ADMIN_ORDERS_PAGE_SIZE = 50;

export type AdminOrderRow = {
  id: string;
  createdAt: Date;
  status: OrderStatus;
  totalPaise: number;
  paymentRef: string | null;
  customerEmail: string;
  /** Snapshot lines, so they render even if the product was edited or deleted. */
  items: {
    productName: string;
    sizeGrams: number;
    grind: GrindValue | null;
    quantity: number;
    unitPricePaise: number;
  }[];
};

export type AdminOrdersPage = {
  orders: AdminOrderRow[];
  total: number;
  page: number;
  pageCount: number;
};

/** Every customer's orders, newest first. Callers check the ADMIN role first. */
export async function listAdminOrders({
  status,
  page = 1,
}: { status?: OrderStatus; page?: number } = {}): Promise<AdminOrdersPage> {
  const where = status ? { status } : {};
  const [rows, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * ADMIN_ORDERS_PAGE_SIZE,
      take: ADMIN_ORDERS_PAGE_SIZE,
      select: {
        id: true,
        createdAt: true,
        status: true,
        totalPaise: true,
        paymentRef: true,
        user: { select: { email: true } },
        items: {
          orderBy: { id: "asc" },
          select: {
            productName: true,
            sizeGrams: true,
            grind: true,
            quantity: true,
            unitPricePaise: true,
          },
        },
      },
    }),
    db.order.count({ where }),
  ]);
  return {
    orders: rows.map(({ user, items, ...order }) => ({
      ...order,
      customerEmail: user.email,
      items: items.map((item) => ({ ...item })),
    })),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / ADMIN_ORDERS_PAGE_SIZE)),
  };
}
