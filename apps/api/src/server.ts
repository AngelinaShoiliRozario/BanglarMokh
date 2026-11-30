import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { buildDeps } from './deps.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const deps = buildDeps(config);

  // Create or update the tables before we accept any request.
  const applied = await deps.db.migrate();
  const app = await buildApp(deps);
  if (applied.length > 0) app.log.info({ applied }, 'database migrations applied');
  app.log.info({ dialect: deps.db.dialect }, 'database ready');

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    app.log.info({ signal }, 'shutting down');
    try {
      await app.close(); // finish running requests first
      await deps.db.close();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'error while shutting down');
      process.exit(1);
    }
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: config.host, port: config.port });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
