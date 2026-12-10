import { loadConfig } from './shared/config.js';
import { createPgDatabase } from './shared/db.js';

async function main() {
  const config = loadConfig();
  const handle = createPgDatabase(config.DATABASE_URL);
  try {
    await handle.migrate();
    console.info('Database migrations applied successfully.');
  } finally {
    await handle.close();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
