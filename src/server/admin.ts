import { db } from "@/lib/db";

export type AdminSummary = {
  products: number;
  activeProducts: number;
  users: number;
  admins: number;
};

/** Counts for the admin dashboard. Callers must check the ADMIN role first. */
export async function getAdminSummary(): Promise<AdminSummary> {
  const [products, activeProducts, users, admins] = await Promise.all([
    db.product.count(),
    db.product.count({ where: { isActive: true } }),
    db.user.count(),
    db.user.count({ where: { role: "ADMIN" } }),
  ]);
  return { products, activeProducts, users, admins };
}
