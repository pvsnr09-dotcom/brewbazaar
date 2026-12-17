import { Suspense } from "react";
import { BlockSkeleton, PageShell } from "@/components/page-shell";
import { requireUser } from "@/server/auth/current-user";

type Props = { path: string; title: string; message: string; testId: string };

/** A logged-in-only page whose real content arrives in a later phase. */
export function ProtectedPlaceholder({ path, title, message, testId }: Props) {
  return (
    <PageShell title={title}>
      <Suspense
        fallback={<BlockSkeleton label={`Loading ${title.toLowerCase()}…`} />}
      >
        <Gate path={path} message={message} testId={testId} />
      </Suspense>
    </PageShell>
  );
}

async function Gate({ path, message, testId }: Omit<Props, "title">) {
  // Server-side check (the proxy's cookie check is only optimistic).
  const user = await requireUser(path);
  return (
    <div data-testid={testId} className="space-y-2">
      <p className="text-brown-muted">
        Signed in as{" "}
        <span className="font-medium text-brown">{user.email}</span>.
      </p>
      <p className="rounded-2xl border border-dashed border-line p-6 text-brown-muted">
        {message}
      </p>
    </div>
  );
}
