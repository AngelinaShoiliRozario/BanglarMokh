import { resolve } from 'node:path';
import { loadConfig } from '../config.js';
import { hashPassword, passwordProblem } from '../lib/password.js';
import { newId } from '../lib/ids.js';
import { nowIso } from '../lib/time.js';
import { newTotpSecret, otpauthUri } from '../lib/totp.js';
import { LocalDiskVault } from '../providers/vault.js';
import { createDatabase } from './index.js';

/**
 * Staff accounts: the people who check papers. They are made HERE, on the server, and never through the website.
 *
 *   npm run staff:create -- <username> <checker|admin>   make an account (asks for a long password, shows the authenticator key once)
 *   npm run staff:list                                   show the accounts (read this every month and turn off the ones not needed)
 *   npm run staff:disable -- <username> [--on]           turn an account off (or on again). Its sessions end at once
 *   npm run staff:reset -- <username>                    a new password and a new authenticator key (all sessions end)
 *
 * Least access: a "checker" sees only requests that wait for a decision. An "admin" can also take a tick back, review a
 * suspended agency and read the log. Give "admin" to very few people.
 * For scripts you may set STAFF_PASSWORD. Normally the password is typed in the terminal and is not shown or saved.
 */

const CTRL_C = String.fromCharCode(3);
const CTRL_D = String.fromCharCode(4);
const DELETE = String.fromCharCode(127);

function askHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY) return Promise.reject(new Error('Run this in a terminal, or set STAFF_PASSWORD'));
  process.stdout.write(question);
  return new Promise((done) => {
    let value = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const onData = (chunk: string): void => {
      for (const c of chunk) {
        if (c === '\r' || c === '\n' || c === CTRL_D) {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', onData);
          process.stdout.write('\n');
          done(value);
          return;
        }
        if (c === CTRL_C) process.exit(130);
        if (c === DELETE || c === '\b') value = value.slice(0, -1);
        else value += c;
      }
    };
    process.stdin.on('data', onData);
  });
}

async function readPassword(): Promise<string> {
  const fromEnv = process.env.STAFF_PASSWORD;
  const password = fromEnv ?? (await askHidden('Password (at least 12 characters): '));
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  if (fromEnv === undefined && (await askHidden('Password again: ')) !== password) throw new Error('The two passwords are not the same');
  return password;
}

const group = (secret: string): string => secret.replace(/(.{4})/g, '$1 ').trim();

const [command, usernameArg, extra] = process.argv.slice(2);
const config = loadConfig();
if (!config.privateKey) {
  console.error('Set PRIVATE_FILES_KEY first: the authenticator keys of the team are locked with it.');
  process.exit(1);
}
const vault = new LocalDiskVault(resolve(config.privateDir), config.privateKey);
const db = createDatabase(config.databaseUrl);

try {
  const username = usernameArg?.toLowerCase();
  if (command === 'list') {
    const rows = await db.staff.users.list();
    if (rows.length === 0) console.log('No staff accounts yet.');
    for (const r of rows) console.log(`${r.username.padEnd(24)} ${r.role.padEnd(8)} ${r.disabledAt ? 'OFF' : 'on '}  last login: ${r.lastLoginAt ?? 'never'}`);
  } else if (command === 'create') {
    if (!username || !/^[a-z0-9._-]{3,40}$/.test(username) || (extra !== 'checker' && extra !== 'admin')) {
      throw new Error('Usage: npm run staff:create -- <username> <checker|admin>   (username: 3-40 letters, digits, . _ -)');
    }
    if (await db.staff.users.byUsername(username)) throw new Error('This username is already used');
    const password = await readPassword();
    const secret = newTotpSecret();
    const id = newId();
    await db.staff.users.insert({
      id, username, passwordHash: await hashPassword(password), totpSealed: vault.sealText('totp', secret, `staff:${id}`), lastTotpStep: null,
      role: extra, failedLogins: 0, lockedUntil: null, disabledAt: null, lastLoginAt: null, createdAt: nowIso(),
    });
    console.log(`Account "${username}" (${extra}) made.`);
    console.log('Add it to an authenticator app now. It is shown only this once:');
    console.log(`  key:  ${group(secret)}`);
    console.log(`  link: ${otpauthUri(username, secret, 'banglarmokh staff')}`);
  } else if (command === 'disable') {
    const row = username ? await db.staff.users.byUsername(username) : undefined;
    if (!row) throw new Error('Usage: npm run staff:disable -- <username> [--on]   (no such account)');
    await db.staff.users.setDisabled(row.id, extra === '--on' ? null : nowIso());
    console.log(extra === '--on' ? `Account "${username}" is on again.` : `Account "${username}" is off. Its sessions ended.`);
  } else if (command === 'reset') {
    const row = username ? await db.staff.users.byUsername(username) : undefined;
    if (!row) throw new Error('Usage: npm run staff:reset -- <username>   (no such account)');
    const password = await readPassword();
    const secret = newTotpSecret();
    await db.staff.users.setCredentials(row.id, await hashPassword(password), vault.sealText('totp', secret, `staff:${row.id}`));
    console.log(`New password and key for "${username}". All its sessions ended. Add the key to an authenticator app now:`);
    console.log(`  key:  ${group(secret)}`);
    console.log(`  link: ${otpauthUri(username!, secret, 'banglarmokh staff')}`);
  } else {
    console.error('Commands: create | list | disable | reset   (see the top of src/db/staff-cli.ts)');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.close();
}
