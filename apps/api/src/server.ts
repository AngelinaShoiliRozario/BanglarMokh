import { buildApp } from './app.js';
import { describeMode, loadConfig } from './config.js';
import { buildDeps } from './deps.js';
import { cleanupUploads } from './lib/cleanup-uploads.js';
import { purgeAuthRows } from './lib/purge-auth.js';
import { maintenanceSummary, runTrustMaintenance } from './modules/trust/maintenance.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const deps = buildDeps(config);

  // Create or update the tables before we accept any request.
  const applied = await deps.db.migrate();
  const app = await buildApp(deps);
  // First of all: which mode is this, and what does it switch off? (development is the default)
  for (const line of describeMode(config)) app.log[line.level](line.text);
  if (applied.length > 0) app.log.info({ applied }, 'database migrations applied');
  app.log.info({ dialect: deps.db.dialect }, 'database ready');

  // Logins that are over (refresh tokens past their 10 days) and old login codes are deleted every hour.
  const purge = () => purgeAuthRows(deps).catch((err) => app.log.error({ err }, 'login clean-up failed'));
  const purgingFirst = setTimeout(() => void purge(), 30_000);
  purgingFirst.unref();
  const purging = setInterval(() => void purge(), 3600_000);
  purging.unref(); // never keeps the server alive by itself

  // Photos and videos that nobody used (a post that was never sent) are removed every hour, after UPLOAD_CLEANUP_HOURS.
  let cleaning: NodeJS.Timeout | undefined;
  if (config.uploadCleanupHours > 0) {
    const run = () =>
      cleanupUploads(deps)
        .then((r) => (r.found > 0 ? app.log.info({ found: r.found, removed: r.removed, failed: r.failed }, 'unused uploads cleaned up') : undefined))
        .catch((err) => app.log.error({ err }, 'upload clean-up failed'));
    cleaning = setInterval(() => void run(), 3600_000);
    cleaning.unref(); // never keeps the server alive by itself
  }

  // Papers, checks and references: things that ran out are closed, "ends soon" reminders are sent once and old photos of finished
  // checks are deleted. It runs a minute after the start and then every hour. Only counts go to the log.
  let maintaining: NodeJS.Timeout | undefined;
  let maintainingFirst: NodeJS.Timeout | undefined;
  const f = config.features;
  if (f.verification || f.privateDocuments || f.companyChecks || f.references) {
    const run = () =>
      runTrustMaintenance(deps, { onError: (step, err) => app.log.error({ err, step }, 'trust maintenance step failed') })
        .then((r) => app.log.info(maintenanceSummary(r), 'trust maintenance done'))
        .catch((err) => app.log.error({ err }, 'trust maintenance failed'));
    maintainingFirst = setTimeout(() => void run(), 60_000);
    maintainingFirst.unref();
    maintaining = setInterval(() => void run(), 3600_000);
    maintaining.unref();
  }

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    app.log.info({ signal }, 'shutting down');
    if (cleaning) clearInterval(cleaning);
    clearInterval(purging);
    clearTimeout(purgingFirst);
    if (maintaining) clearInterval(maintaining);
    if (maintainingFirst) clearTimeout(maintainingFirst);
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
