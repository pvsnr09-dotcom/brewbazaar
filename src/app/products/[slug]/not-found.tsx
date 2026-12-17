import { NotFoundContent } from "@/components/not-found-content";

export default function ProductNotFound() {
  return (
    <NotFoundContent
      title="Product not found"
      message="We couldn't find that tea or coffee. It may have been removed or renamed."
    />
  );
}
