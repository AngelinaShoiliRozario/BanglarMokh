import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backfillVideos } from '../src/lib/backfill-videos.js';
import { newId } from '../src/lib/ids.js';
import { randomHex } from '../src/lib/crypto.js';
import { nowIso } from '../src/lib/time.js';
import { createTestApp, hasFfmpeg, makeVideo, signUp, type Person, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

/** A video as the OLD server stored it: the file as it came from the phone, with no size in our records. */
async function oldVideo(owner: Person, bytes: Buffer) {
  const name = `${randomHex(16)}.mp4`;
  writeFileSync(join(t.deps.config.uploadDir, name), bytes);
  const url = `/uploads/${name}`;
  await t.deps.db.uploads.insert({ id: newId(), ownerId: owner.id, kind: 'video', url, bytes: bytes.length, createdAt: nowIso() });
  return { url, path: join(t.deps.config.uploadDir, name) };
}
const post = (p: Person, url: string) => p.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'old video', media: [{ type: 'video', url }] });
const lines: string[] = [];
const run = (options: { dryRun?: boolean; measureOnly?: boolean } = {}) => backfillVideos({ db: t.deps.db, config: t.deps.config }, { ...options, log: (l) => lines.push(l) });

describe.skipIf(!hasFfmpeg)('the one-time script for old videos', () => {
  it('measures an old video, removes its hidden data, and keeps the same link', async () => {
    const a = await signUp(t);
    const original = makeVideo({ width: 72, height: 128, seconds: 2, metadata: { location: '+38.7223-009.1393/SECRET-PLACE' } });
    const old = await oldVideo(a, original);
    const made = await post(a, old.url);
    expect(made.status).toBe(201);
    expect(made.json.media[0]).toMatchObject({ width: null, height: null }); // the old state

    const dry = await run({ dryRun: true });
    expect(dry.checked).toBeGreaterThanOrEqual(1);
    expect(readFileSync(old.path).includes(Buffer.from('SECRET-PLACE'))).toBe(true); // a dry run changes nothing
    expect((await a.call('GET', `/v1/posts/${made.json.id}`)).json.media[0].width).toBeNull();

    const done = await run();
    expect(done.cleaned).toBeGreaterThanOrEqual(1);
    expect(readFileSync(old.path).includes(Buffer.from('SECRET-PLACE'))).toBe(false);
    expect((await a.call('GET', `/v1/posts/${made.json.id}`)).json.media[0]).toEqual({ type: 'video', url: old.url, width: 72, height: 128, durationSec: 2 });
    // The new size of the file is in our records too.
    const [stored] = await t.deps.db.uploads.sizesOf(a.id, [old.url]).then((m) => [m.get(old.url)]);
    expect(stored).toMatchObject({ width: 72, height: 128, durationSec: 2 });

    // Run again: nothing left to do for this one.
    const before = readFileSync(old.path);
    await run();
    expect(readFileSync(old.path).equals(before)).toBe(true);
    expect(existsSync(`${old.path}.new`)).toBe(false);
  });

  it('can only measure and leave the file as it is', async () => {
    const a = await signUp(t);
    const original = makeVideo({ width: 48, height: 64, metadata: { title: 'SECRET-TITLE' } });
    const old = await oldVideo(a, original);
    const made = await post(a, old.url);
    const result = await run({ measureOnly: true });
    expect(result.measured).toBeGreaterThanOrEqual(1);
    expect(readFileSync(old.path).equals(original)).toBe(true);
    expect((await a.call('GET', `/v1/posts/${made.json.id}`)).json.media[0]).toMatchObject({ width: 48, height: 64 });
  });

  it('counts missing and unreadable files and keeps going', async () => {
    const a = await signUp(t);
    const missing = await oldVideo(a, makeVideo());
    rmSync(missing.path); // the file was deleted from the disk
    await oldVideo(a, Buffer.from('this is not a video at all'));
    const fine = await oldVideo(a, makeVideo({ width: 40, height: 40 }));
    const result = await run();
    expect(result.missing).toBeGreaterThanOrEqual(1);
    expect(result.unreadable).toBeGreaterThanOrEqual(1);
    expect(result.cleaned).toBeGreaterThanOrEqual(1);
    expect((await t.deps.db.uploads.sizesOf(a.id, [fine.url])).get(fine.url)).toMatchObject({ width: 40, height: 40 });
    expect(lines.join('\n')).not.toMatch(/\+\d{6}|SECRET/); // the report never shows personal data
  });
});
