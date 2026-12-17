import { connection } from "next/server";
import { db } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

// Single-flight: health checks that arrive while a `SELECT 1` is already running share its
// result instead of each opening another database connection. A burst of probes therefore costs
// one round trip and one connection, and every answer still comes from a live query.
let inFlight: Promise<boolean> | null = null;

function pingDatabase(): Promise<boolean> {
  inFlight ??= db.$queryRaw`SELECT 1`
    .then(
      () => true,
      () => false,
    )
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/**
 * Liveness + database check. connection() stops prerendering, so this handler never runs at
 * build time and is never cached. The response never includes error details or connection info.
 */
export async function GET() {
  await connection();
  const time = new Date().toISOString();
  const dbOk = await pingDatabase();
  return Response.json(
    dbOk
      ? { status: "ok", db: "ok", time }
      : { status: "error", db: "error", time },
    { status: dbOk ? 200 : 503, headers: NO_STORE },
  );
}
