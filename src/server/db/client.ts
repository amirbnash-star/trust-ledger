/* The Prisma client, with the driver adapter chosen from DATABASE_URL (SQLite locally, Postgres in production). */
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

export const databaseUrl = () => process.env.DATABASE_URL || 'file:./dev.db';
export const isPostgres = () => /^postgres(ql)?:\/\//.test(databaseUrl());

function create(): PrismaClient {
  const url = databaseUrl();
  const adapter = isPostgres() ? new PrismaPg({ connectionString: url }) : new PrismaBetterSqlite3({ url });
  return new PrismaClient({ adapter });
}

const g = globalThis as unknown as { __prisma?: PrismaClient };
/** One client per process (Next.js dev reloads modules, so keep it on globalThis). */
export const db: PrismaClient = g.__prisma ?? (g.__prisma = create());
