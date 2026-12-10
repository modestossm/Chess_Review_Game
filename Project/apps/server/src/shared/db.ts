import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

export type ServerDb = NodePgDatabase;

export interface DatabaseHandle {
  db: ServerDb;
  ping: () => Promise<boolean>;
  migrate: (migrationsFolder?: string) => Promise<void>;
  close: () => Promise<void>;
}

export function getDefaultMigrationsFolder(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '../../drizzle');
}

export function createPgDatabase(databaseUrl: string): DatabaseHandle {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  const db = drizzlePg(pool);

  return {
    db,
    async ping() {
      try {
        await db.execute(sql`SELECT 1`);
        return true;
      } catch {
        return false;
      }
    },
    async migrate(migrationsFolder = getDefaultMigrationsFolder()) {
      if (!fs.existsSync(migrationsFolder)) {
        throw new Error(`Migrations folder not found: ${migrationsFolder}`);
      }
      await migratePg(db, { migrationsFolder });
    },
    async close() {
      await pool.end();
    },
  };
}
