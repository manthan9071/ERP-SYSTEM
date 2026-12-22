const { ENV } = require('./env');
const { LocalPrismaAdapter } = require('./localPrismaAdapter');

let client = null;
let dbMode = 'local_adapter'; // 'postgresql_prisma' | 'local_adapter'

async function initPrisma() {
  if (ENV.DATABASE_URL) {
    try {
      const { PrismaClient } = require('@prisma/client');
      const pgPrisma = new PrismaClient();
      await pgPrisma.$connect();
      await pgPrisma.$queryRaw`SELECT 1`;
      client = pgPrisma;
      dbMode = 'postgresql_prisma';
      console.log('[DB] Connected to PostgreSQL via Prisma ORM');
      return client;
    } catch (err) {
      console.warn('[DB] PostgreSQL unavailable, using Prisma-compatible local adapter:', err.message);
    }
  }
  client = new LocalPrismaAdapter();
  dbMode = 'local_adapter';
  console.log('[DB] Using LocalPrismaAdapter (set DATABASE_URL in .env for PostgreSQL)');
  return client;
}

function getDb() {
  if (!client) {
    client = new LocalPrismaAdapter();
  }
  return client;
}

function getDbStatus() {
  return {
    mode: dbMode,
    prismaActive: dbMode === 'postgresql_prisma',
    postgresConfigured: Boolean(ENV.DATABASE_URL),
    redisConfigured: Boolean(ENV.REDIS_URL)
  };
}

module.exports = { initPrisma, getDb, getDbStatus };
