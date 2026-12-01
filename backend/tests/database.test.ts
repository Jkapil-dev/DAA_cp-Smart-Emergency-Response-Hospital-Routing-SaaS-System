import { PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';

const prisma = new PrismaClient();

afterAll(async () => {
  await prisma.$disconnect();
});

describe.sequential('PostgreSQL integration', () => {
  it.runIf(Boolean(process.env.DATABASE_URL))(
    'executes a real database query',
    async () => {
      const rows = await prisma.$queryRaw<Array<{ result: number }>>`
        SELECT 1 AS result
      `;
      expect(rows[0]?.result).toBe(1);
    }
  );
});
