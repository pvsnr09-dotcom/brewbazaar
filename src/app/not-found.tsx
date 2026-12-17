import type { Metadata } from "next";
import { NotFoundContent } from "@/components/not-found-content";

export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <NotFoundContent
      title="Page not found"
      message="We couldn't find what you were looking for. It may have been moved or no longer exists."
    />
  );
}
