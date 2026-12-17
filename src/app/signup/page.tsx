import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SignupForm } from "@/components/auth-forms";
import { BlockSkeleton } from "@/components/page-shell";
import { safeNextPath } from "@/lib/auth-paths";

export const metadata: Metadata = {
  title: "Create an account",
  description:
    "Create a BrewBazaar account to keep a cart, check out and see your orders.",
};

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-semibold">Create an account</h1>
      <div className="mt-6 rounded-2xl border border-line bg-white/60 p-6">
        <Suspense
          fallback={<BlockSkeleton label="Loading the sign-up form…" />}
        >
          <SignupFormForRequest searchParams={searchParams} />
        </Suspense>
      </div>
      <p className="mt-6 text-sm text-brown-muted">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-medium text-brown underline underline-offset-4"
        >
          Log in
        </Link>
      </p>
    </div>
  );
}

async function SignupFormForRequest({
  searchParams,
}: Pick<PageProps<"/signup">, "searchParams">) {
  const { next } = await searchParams;
  return (
    <SignupForm next={safeNextPath(Array.isArray(next) ? next[0] : next)} />
  );
}
