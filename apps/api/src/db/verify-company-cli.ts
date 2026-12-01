import { loadConfig } from '../config.js';
import { nowIso } from '../lib/time.js';
import { createDatabase } from './index.js';

/**
 * Staff only: give a company the green check, or take it away.
 *
 *   npm run staff:verify-company -- <company-id>            show the company, then verify it
 *   npm run staff:verify-company -- <company-id> --remove   take the check away
 *
 * There is no web or API route for this on purpose. A badge that anybody can ask for is worth nothing.
 * Before you run it, check the company yourself (for example in the official Portuguese company register)
 * and make sure the name and the tax number you see here belong together.
 */
const [id, flag] = process.argv.slice(2);
if (!id) {
  console.error('Usage: npm run staff:verify-company -- <company-id> [--remove]');
  process.exit(1);
}
const config = loadConfig();
const db = createDatabase(config.databaseUrl);
try {
  const company = await db.companies.byId(id);
  if (!company) {
    console.error('No company with this id.');
    process.exitCode = 1;
  } else {
    console.log(`Company: ${company.name} | city: ${company.city} | tax number: ${company.nipc ?? '(none given)'} | verified: ${company.verifiedAt ?? 'no'}`);
    if (flag === '--remove') {
      await db.companies.setVerified(company.id, null);
      console.log('Verified badge removed.');
    } else {
      await db.companies.setVerified(company.id, nowIso());
      console.log('Verified badge given.');
    }
  }
} finally {
  await db.close();
}
