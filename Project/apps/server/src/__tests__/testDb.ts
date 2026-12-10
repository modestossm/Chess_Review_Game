import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { buildApp } from '../app.js';
import type { RealtimeTimingConfig } from '../modules/realtime/index.js';
import { loadConfig } from '../shared/config.js';
import { createPgDatabase, getDefaultMigrationsFolder, type ServerDb } from '../shared/db.js';
import { ConsoleEmailSender } from '../shared/email/index.js';

export interface TestContext {
  app: Awaited<ReturnType<typeof buildApp>>;
  db: ServerDb;
  emailSender: ConsoleEmailSender;
  close: () => Promise<void>;
}

export async function createTestContext(options?: {
  realtimeTimings?: Partial<RealtimeTimingConfig>;
}): Promise<TestContext> {
  const config = loadConfig({
    NODE_ENV: 'test',
    JWT_SECRET: 'test-only-jwt-secret-key-at-least-32-chars-long',
    APP_ORIGIN: 'http://localhost:5173',
    EMAIL_PROVIDER: 'console',
    COOKIE_SECURE: 'false',
  });

  const emailSender = new ConsoleEmailSender({ logToConsole: false });
  const migrationsFolder = getDefaultMigrationsFolder();

  const testDbUrl = process.env.TEST_DATABASE_URL;
  if (testDbUrl) {
    const pgHandle = createPgDatabase(testDbUrl);
    await pgHandle.migrate(migrationsFolder);
    const app = await buildApp({
      config,
      db: pgHandle.db,
      pingDb: pgHandle.ping,
      emailSender,
      disableRateLimit: true,
      disableLogging: true,
      realtimeTimings: options?.realtimeTimings,
    });
    return {
      app,
      db: pgHandle.db,
      emailSender,
      async close() {
        await app.close();
        await pgHandle.close();
      },
    };
  }

  const pglite = new PGlite();
  const db = drizzlePglite(pglite);
  await migratePglite(db, { migrationsFolder });

  const compatibleDb = db as unknown as ServerDb;
  const app = await buildApp({
    config,
    db: compatibleDb,
    pingDb: async () => {
      try {
        await compatibleDb.execute(sql`SELECT 1`);
        return true;
      } catch {
        return false;
      }
    },
    emailSender,
    disableRateLimit: true,
    disableLogging: true,
    realtimeTimings: options?.realtimeTimings,
  });

  return {
    app,
    db: compatibleDb,
    emailSender,
    async close() {
      await app.close();
      await pglite.close();
    },
  };
}
