// Starts the API for the browser tests: a fresh database with the demo people, on its own port.
// Playwright runs this file (see playwright.config.ts). It is only for tests: the login code is echoed and rate limits are off.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const apiDir = resolve(here, '../../api');
const dataDir = resolve(here, '../.e2e-data');
const tsx = resolve(apiDir, '../../node_modules/.bin/tsx');

rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });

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
};

const seed = spawnSync(tsx, ['src/db/seed.ts'], { cwd: apiDir, env, stdio: ['ignore', 'ignore', 'inherit'] });
if (seed.status !== 0) {
  console.error('The demo data could not be made.');
  process.exit(seed.status ?? 1);
}

const server = spawn(tsx, ['src/server.ts'], { cwd: apiDir, env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));
