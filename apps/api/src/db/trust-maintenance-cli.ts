import { loadConfig } from '../config.js';
import { buildDeps } from '../deps.js';
import { maintenanceSummary, runTrustMaintenance } from '../modules/trust/maintenance.js';

/**
 * Staff only: run the housekeeping of papers, checks and references once.
 *
 *   npm run staff:maintenance
 *
 * The server does this by itself every hour. It closes ticks, papers, company checks and reference links that ran out, sends the
 * "ends soon" reminders once, deletes old photos of finished checks and removes old team sessions. Only counts are printed.
 */
const config = loadConfig();
const deps = buildDeps(config);
try {
  await deps.db.migrate();
  const result = await runTrustMaintenance(deps, { onError: (step, err) => console.error(`step "${step}" failed: ${err instanceof Error ? err.message : 'unknown error'}`) });
  console.log(JSON.stringify(maintenanceSummary(result)));
  if (result.failedSteps.length > 0) process.exitCode = 1;
} finally {
  await deps.db.close();
}
