import { buildApp } from './app.js';
import { loadConfig } from './shared/config.js';
import { createPgDatabase } from './shared/db.js';
import { createEmailSender } from './shared/email/index.js';

async function start() {
  const config = loadConfig();
  const dbHandle = createPgDatabase(config.DATABASE_URL);

  if (config.AUTO_MIGRATE) {
    await dbHandle.migrate();
  }

  const emailSender = createEmailSender(config);
  const app = await buildApp({
    config,
    db: dbHandle.db,
    pingDb: dbHandle.ping,
    emailSender,
  });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down server');
    await app.close();
    await dbHandle.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({
    host: config.HOST,
    port: config.PORT,
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
