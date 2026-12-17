import type { Metadata } from "next";
import { ProtectedPlaceholder } from "@/components/protected-placeholder";

export const metadata: Metadata = { title: "Your orders" };

export default function OrdersPage() {
  return (
    <ProtectedPlaceholder
      path="/orders"
      title="Your orders"
      message="Your order history arrives in Phase 4."
      testId="orders-page"
    />
  );
}
