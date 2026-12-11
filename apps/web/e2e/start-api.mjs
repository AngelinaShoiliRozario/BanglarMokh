// Starts the API for the browser tests: a fresh database with the demo people, on its own port.
// Playwright runs this file (see playwright.config.ts). It is only for tests: the login code is echoed and rate limits are off.
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const apiDir = resolve(here, '../../api');
const dataDir = resolve(here, '../.e2e-data');
const tsx = resolve(apiDir, '../../node_modules/.bin/tsx');

rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });

// E2E_FEATURES=on switches on every part of the checks and papers work (the "flags"), makes a private folder and a key for it,
// and makes two team accounts (a checker and an admin) for the tests. Without it, the server runs like a normal fresh install: all flags off.
const featuresOn = process.env.E2E_FEATURES === 'on';
const webPort = process.env.E2E_WEB_PORT ?? '5273';

const env = {
  ...process.env,
  NODE_ENV: 'development',
  HOST: '127.0.0.1',
  PORT: process.env.E2E_API_PORT ?? '4100',
  DATABASE_URL: `sqlite:${dataDir}/e2e.db`,
  UPLOAD_DIR: `${dataDir}/uploads`,
  CORS_ORIGINS: `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}`,
  APP_SECRET: 'e2e-only-secret-not-for-real-use-0123456789abcdef',
  DEV_OTP_ECHO: 'true',
  RATE_LIMIT: 'false',
  LOG_LEVEL: 'warn',
  ...(featuresOn
    ? {
        FEATURE_VERIFICATION: 'true',
        FEATURE_PRIVATE_DOCUMENTS: 'true',
        FEATURE_COMPANY_CHECKS: 'true',
        FEATURE_REFERENCES: 'true',
        PRIVATE_FILES_KEY: randomBytes(32).toString('hex'),
        PRIVATE_DIR: `${dataDir}/private`,
        PUBLIC_WEB_URL: `http://localhost:${webPort}`,
      }
    : {}),
};

const seed = spawnSync(tsx, ['src/db/seed.ts'], { cwd: apiDir, env, stdio: ['ignore', 'ignore', 'inherit'] });
if (seed.status !== 0) {
  console.error('The demo data could not be made.');
  process.exit(seed.status ?? 1);
}

if (featuresOn) {
  // The team accounts are made the way a real server does it (the command line), with a password from the environment.
  // The authenticator key is written to a file that only the tests read.
  const accounts = {};
  for (const [username, role] of [['e2echecker', 'checker'], ['e2eadmin', 'admin']]) {
    const password = `e2e-only-${randomBytes(12).toString('hex')}`;
    const made = spawnSync(tsx, ['src/db/staff-cli.ts', 'create', username, role], { cwd: apiDir, env: { ...env, STAFF_PASSWORD: password }, encoding: 'utf8' });
    const key = /key:\s+([A-Z2-7 ]+)/.exec(made.stdout ?? '')?.[1]?.replace(/\s+/g, '');
    if (made.status !== 0 || !key) {
      console.error(`The team account ${username} could not be made.`, made.stderr);
      process.exit(1);
    }
    accounts[username] = { username, password, key, role };
  }
  writeFileSync(`${dataDir}/staff.json`, JSON.stringify(accounts));
}

// The server speaks (and the test "SMS" lands) in a log file as well, so a test can read the link that a text message would have carried.
const log = createWriteStream(`${dataDir}/api.log`, { flags: 'a' });
const server = spawn(tsx, ['src/server.ts'], { cwd: apiDir, env, stdio: ['ignore', 'pipe', 'inherit'] });
server.stdout.on('data', (chunk) => {
  log.write(chunk);
  process.stdout.write(chunk);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));
