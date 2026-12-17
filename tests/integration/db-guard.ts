import type { PrismaClient } from "@prisma/client";

export const TEST_DATABASE_NAME = "brewbazaar_test";

/** Throws unless the client is connected to the test database. Call before touching any data. */
export async function assertTestDatabase(db: PrismaClient): Promise<void> {
  const [row] = await db.$queryRaw<
    { current_database: string }[]
  >`SELECT current_database()`;
  if (row?.current_database !== TEST_DATABASE_NAME) {
    throw new Error(
      `Refusing to run integration tests: connected to "${row?.current_database}", expected "${TEST_DATABASE_NAME}".`,
    );
  }
}
