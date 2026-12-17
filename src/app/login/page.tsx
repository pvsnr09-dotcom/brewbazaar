import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth-forms";
import { BlockSkeleton } from "@/components/page-shell";
import { safeNextPath } from "@/lib/auth-paths";

export const metadata: Metadata = {
  title: "Log in",
  description: "Log in to your BrewBazaar account.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-semibold">Log in</h1>
      <div className="mt-6 rounded-2xl border border-line bg-white/60 p-6">
        {/* searchParams are request data, so the form streams in behind this boundary. */}
        <Suspense fallback={<BlockSkeleton label="Loading the login form…" />}>
          <LoginFormForRequest searchParams={searchParams} />
        </Suspense>
      </div>
      <p className="mt-6 text-sm text-brown-muted">
        New to BrewBazaar?{" "}
        <Link
          href="/signup"
          className="font-medium text-brown underline underline-offset-4"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}

async function LoginFormForRequest({
  searchParams,
}: Pick<PageProps<"/login">, "searchParams">) {
  const { next } = await searchParams;
  return (
    <LoginForm next={safeNextPath(Array.isArray(next) ? next[0] : next)} />
  );
}
