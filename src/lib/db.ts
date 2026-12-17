import { PrismaClient } from "@prisma/client";

function createClient() {
  return new PrismaClient({
    // passwordHash never leaves the database by default: every query omits it unless it
    // explicitly asks for it with `omit: { passwordHash: false }` (only the login check does).
    omit: { user: { passwordHash: true } },
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export type Db = ReturnType<typeof createClient>;

// One PrismaClient per process. In development, Next.js hot reload re-evaluates modules,
// so the client is cached on globalThis to avoid opening a new connection pool each time.
const globalForPrisma = globalThis as unknown as { prisma?: Db };

export const db: Db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
