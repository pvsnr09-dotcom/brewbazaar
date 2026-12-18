import type { NextRequest } from "next/server";
import { adminOrdersQuerySchema } from "@/lib/validation/admin";
import { json, requireAdminApi } from "@/server/auth/http";
import { listAdminOrders } from "@/server/admin-orders";

/** GET ?status=&page= → every customer's orders, newest first. ADMIN only. */
export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request);
  if (!guard.ok) return guard.response;
  const query = adminOrdersQuerySchema.parse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  return json(await listAdminOrders(query));
}
