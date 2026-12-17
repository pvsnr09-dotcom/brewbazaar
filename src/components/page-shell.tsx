import type { ReactNode } from "react";

/** Narrow centred page with a heading; the heading ships in the static shell. */
export function PageShell({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      {title && (
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">
          {title}
        </h1>
      )}
      <div className={title ? "mt-6" : undefined}>{children}</div>
    </div>
  );
}

export function BlockSkeleton({ label }: { label: string }) {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{label}</span>
      <div
        className="h-5 w-2/3 animate-pulse rounded bg-cream-deep"
        aria-hidden="true"
      />
      <div
        className="h-5 w-1/2 animate-pulse rounded bg-cream-deep"
        aria-hidden="true"
      />
      <div
        className="h-10 w-32 animate-pulse rounded-full bg-cream-deep"
        aria-hidden="true"
      />
    </div>
  );
}
