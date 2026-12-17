import type { Metadata } from "next";
import { ProtectedPlaceholder } from "@/components/protected-placeholder";

export const metadata: Metadata = { title: "Your cart" };

export default function CartPage() {
  return (
    <ProtectedPlaceholder
      path="/cart"
      title="Your cart"
      message="Your cart and its total arrive in Phase 4."
      testId="cart-page"
    />
  );
}
