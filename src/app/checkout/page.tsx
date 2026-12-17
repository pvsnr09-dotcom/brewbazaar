import type { Metadata } from "next";
import { ProtectedPlaceholder } from "@/components/protected-placeholder";

export const metadata: Metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return (
    <ProtectedPlaceholder
      path="/checkout"
      title="Checkout"
      message="Checkout with the test card arrives in Phase 4."
      testId="checkout-page"
    />
  );
}
