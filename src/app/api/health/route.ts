import { connection } from "next/server";
import { db } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/**
 * Liveness + database check. connection() stops prerendering, so this handler never runs at
 * build time and is never cached: every GET runs a real `SELECT 1`. The response never includes
 * error details or connection info.
 */
export async function GET() {
  await connection();
  const time = new Date().toISOString();
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json(
      { status: "ok", db: "ok", time },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return Response.json(
      { status: "error", db: "error", time },
      { status: 503, headers: NO_STORE },
    );
  }
}
