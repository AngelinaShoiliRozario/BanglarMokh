import { loadConfig } from '../config.js';
import { nowIso } from '../lib/time.js';
import { refreshCompany } from '../modules/trust/company-state.js';
import { createDatabase } from './index.js';

/**
 * Staff only: give a company the green check, or take it away, or suspend / reopen a page.
 *
 *   npm run staff:verify-company -- <company-id>              show the company, then verify it
 *   npm run staff:verify-company -- <company-id> --remove     take the check away
 *   npm run staff:verify-company -- <company-id> --suspend    close the page at once: jobs hidden, no papers can be seen
 *   npm run staff:verify-company -- <company-id> --reinstate  open the page again
 *
 * There is no web or API route for the first two on purpose. A badge that anybody can ask for is worth nothing.
 * Before you run it, check the company yourself (for example in the official Portuguese company register)
 * and make sure the name and the tax number you see here belong together.
 *
 * When FEATURE_COMPANY_CHECKS is ON, the checklist decides (tax number, registry, tax and social security papers,
 * contact person, and the licence of an agency). Then the first two commands are refused: use the staff screen.
 */
const [id, flag] = process.argv.slice(2);
if (!id) {
  console.error('Usage: npm run staff:verify-company -- <company-id> [--remove | --suspend | --reinstate]');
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
    console.log(`Company: ${company.name} | city: ${company.city} | tax number: ${company.nipc ?? '(none given)'} | verified: ${company.verifiedAt ?? 'no'} | suspended: ${company.suspendedAt ?? 'no'}`);
    const now = nowIso();
    if (flag === '--suspend') {
      await db.transaction(async (tx) => {
        await tx.companies.setSuspended(company.id, now, now);
        await tx.companies.setVerified(company.id, null);
        await tx.jobs.hideActiveOfCompany(company.id, now);
        await tx.papers.shares.stopForCompany(company.id, now);
      });
      console.log('Page suspended: its jobs are hidden and its papers access is closed.');
    } else if (flag === '--reinstate') {
      await db.transaction(async (tx) => {
        await tx.companies.setSuspended(company.id, null, now);
        if (config.features.companyChecks) await refreshCompany(tx, company.id, now);
      });
      console.log('Page opened again. Jobs that were hidden stay hidden: the owner posts them again.');
    } else if (config.features.companyChecks) {
      console.error('FEATURE_COMPANY_CHECKS is on: the checklist decides. Use the staff screen to accept or take back a check.');
      process.exitCode = 1;
    } else if (flag === '--remove') {
      await db.companies.setVerified(company.id, null);
      console.log('Verified badge removed.');
    } else {
      await db.companies.setVerified(company.id, now);
      console.log('Verified badge given.');
    }
  }
} finally {
  await db.close();
}
