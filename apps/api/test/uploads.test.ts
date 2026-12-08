import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { createTestApp, hasFfmpeg, hasVpx, makePng, makeVideo, probe, signUp, upload, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});

const mp4 = () => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.from([0, 0, 2, 0]), Buffer.from('isomiso2'), Buffer.alloc(300, 7)]);
const webm = () => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(300, 3)]);
const ogg = () => Buffer.concat([Buffer.from('OggS'), Buffer.alloc(300, 5)]);
const m4a = () => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypM4A '), Buffer.from([0, 0, 0, 0]), Buffer.from('M4A isom'), Buffer.alloc(300, 9)]);

describe('uploading pictures', () => {
  it('re-draws every picture as a small WebP and gives it a random name', async () => {
    const p = await signUp(t);
    const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#e04b35' } }).jpeg().toBuffer();
    const res = await upload(t, p, 'image', big, { filename: 'holiday.JPG', mime: 'image/jpeg' });
    expect(res.status).toBe(201);
    expect(res.json.url).toMatch(/^\/uploads\/[a-f0-9]{32}\.webp$/); // the original name never survives
    expect(res.json).toMatchObject({ kind: 'image', width: 1600, height: 1200 });
    expect(res.json.bytes).toBeLessThan(big.length);
  });

  it('removes hidden data such as the phone location (GPS)', async () => {
    const p = await signUp(t);
    const withExif = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#0a5c45' } })
      .jpeg()
      .withExif({ IFD0: { Copyright: 'SECRET-OWNER-MARK', ImageDescription: 'taken at my home' } })
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeTruthy(); // the test picture really has hidden data
    const res = await upload(t, p, 'image', withExif, { filename: 'a.jpg', mime: 'image/jpeg' });
    expect(res.status).toBe(201);
    const stored = readFileSync(`${t.deps.config.uploadDir}/${res.json.url.replace('/uploads/', '')}`);
    expect((await sharp(stored).metadata()).exif).toBeUndefined();
    expect(stored.includes(Buffer.from('SECRET-OWNER-MARK'))).toBe(false);
  });

  it('serves the file with locked-down headers, and long caching', async () => {
    const p = await signUp(t);
    const up = (await upload(t, p, 'image', await makePng(), { filename: 'a.png', mime: 'image/png' })).json;
    const res = await t.app.inject({ method: 'GET', url: up.url });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(String(res.headers['cache-control'])).toMatch(/immutable/);
    expect((await sharp(res.rawPayload).metadata()).format).toBe('webp');
  });

  it('refuses files that only PRETEND to be pictures', async () => {
    const p = await signUp(t);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const html = Buffer.from('<html><script>alert(1)</script></html>' + ' '.repeat(100));
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(300, 0)]);
    const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(300, 0)]);
    const php = Buffer.from('<?php system($_GET["c"]); ?>' + ' '.repeat(100));
    for (const [name, data, mime] of [['x.png', svg, 'image/png'], ['x.png', html, 'image/png'], ['x.jpg', exe, 'image/jpeg'], ['x.png', gif, 'image/png'], ['x.png', php, 'image/png']] as const) {
      const res = await upload(t, p, 'image', data, { filename: name, mime });
      expect(res.status, name).toBe(422);
      expect(res.json.error.code).toBe('bad_file_type');
    }
    // a real picture header followed by garbage
    const broken = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 1)]);
    expect((await upload(t, p, 'image', broken, { filename: 'b.png', mime: 'image/png' })).json.error.code).toBe('bad_image');
    expect((await upload(t, p, 'image', Buffer.alloc(5), { filename: 'tiny.png' })).status).toBe(422);
  });

  it('refuses a "decompression bomb" (a small file that expands to a huge picture)', async () => {
    const p = await signUp(t);
    const bomb = await sharp({ create: { width: 8000, height: 8000, channels: 3, background: '#000000' } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(2_000_000); // small to send, 64 million pixels to open
    const res = await upload(t, p, 'image', bomb, { filename: 'bomb.png', mime: 'image/png' });
    expect(res.status).toBe(422);
    expect(res.json.error.code).toBe('bad_image');
  });
});

describe('uploading videos and voice', () => {
  it('accepts WebM, Ogg and M4A voice notes as they are', async () => {
    const p = await signUp(t);
    expect((await upload(t, p, 'audio', webm())).json.url).toMatch(/\.webm$/);
    expect((await upload(t, p, 'audio', ogg())).json.url).toMatch(/\.ogg$/);
    expect((await upload(t, p, 'audio', m4a())).json.url).toMatch(/\.m4a$/);
  });

  it.skipIf(!hasFfmpeg)('measures a video, keeps its sound, and serves it so it can seek', async () => {
    const p = await signUp(t);
    const res = await upload(t, p, 'video', makeVideo({ width: 72, height: 128, seconds: 2 }));
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ kind: 'video', width: 72, height: 128, durationSec: 2, url: expect.stringMatching(/^\/uploads\/[a-f0-9]{32}\.mp4$/) });
    const stored = `${t.deps.config.uploadDir}/${res.json.url.replace('/uploads/', '')}`;
    const info = probe(stored);
    expect(info.streams.map((s) => s.codec_type).sort()).toEqual(['audio', 'video']);
    const served = await t.app.inject({ method: 'GET', url: res.json.url });
    expect(served.headers['content-type']).toBe('video/mp4');
    expect(served.headers['accept-ranges']).toBe('bytes');
  });

  it.skipIf(!hasFfmpeg)('removes hidden data such as the GPS place and the title', async () => {
    const p = await signUp(t);
    const original = makeVideo({ metadata: { location: '+38.7223-009.1393/SECRET-PLACE', title: 'SECRET-TITLE', comment: 'SECRET-COMMENT' } });
    expect(original.includes(Buffer.from('SECRET-PLACE'))).toBe(true); // the test video really has hidden data
    const res = await upload(t, p, 'video', original);
    expect(res.status).toBe(201);
    const stored = readFileSync(`${t.deps.config.uploadDir}/${res.json.url.replace('/uploads/', '')}`);
    for (const secret of ['SECRET-PLACE', 'SECRET-TITLE', 'SECRET-COMMENT', '38.7223']) expect(stored.includes(Buffer.from(secret)), secret).toBe(false);
    // Only the plain "what kind of file is this" tags of the container may stay. No title, place, comment, date or maker.
    const left = Object.keys(probe(`${t.deps.config.uploadDir}/${res.json.url.replace('/uploads/', '')}`).format.tags ?? {});
    expect(left.filter((k) => !['major_brand', 'minor_version', 'compatible_brands'].includes(k))).toEqual([]);
  });

  it.skipIf(!hasFfmpeg)('uses the size people see: a phone video stored sideways with a rotation tag is tall', async () => {
    const p = await signUp(t);
    const res = await upload(t, p, 'video', makeVideo({ width: 128, height: 72, rotate: 90 }));
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ width: 72, height: 128 }); // 9:16, not 16:9
    // The clean copy still carries the rotation, so the player turns it the same way.
    const turned = probe(`${t.deps.config.uploadDir}/${res.json.url.replace('/uploads/', '')}`).streams.find((s) => s.codec_type === 'video')!;
    const rotation = turned.side_data_list?.find((d: any) => typeof d.rotation === 'number')?.rotation ?? Number(turned.tags?.rotate ?? 0);
    expect(Math.abs(Math.round(rotation)) % 180).toBe(90);
  });

  it.skipIf(!hasVpx)('accepts a WebM video too', async () => {
    const p = await signUp(t);
    const res = await upload(t, p, 'video', makeVideo({ format: 'webm', width: 80, height: 60 }));
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({ url: expect.stringMatching(/\.webm$/), width: 80, height: 60 });
  });

  it.skipIf(!hasFfmpeg)('refuses a file that only has the first bytes of a video, and a video that is too long', async () => {
    const p = await signUp(t);
    for (const fake of [mp4(), webm()]) {
      const res = await upload(t, p, 'video', fake);
      expect(res.status).toBe(422);
      expect(res.json.error.code).toBe('bad_video');
    }
    const long = await upload(t, p, 'video', makeVideo({ width: 16, height: 16, seconds: 3700, sound: false }));
    expect(long.status).toBe(422);
    expect(long.json.error.code).toBe('video_too_long');
  });

  it('refuses a video when ffmpeg is missing, instead of keeping it with its hidden data', async () => {
    const broken = await createTestApp({ FFMPEG_PATH: '/nonexistent/ffmpeg', FFPROBE_PATH: '/nonexistent/ffprobe' });
    try {
      const p = await signUp(broken);
      const fake = mp4();
      const res = await upload(broken, p, 'video', fake);
      expect(res.status).toBe(503);
      expect(res.json.error.code).toBe('video_unavailable');
      expect(readdirSync(broken.deps.config.uploadDir)).toHaveLength(0); // nothing was saved
      expect((await upload(broken, p, 'image', await makePng())).status).toBe(201); // pictures still work
    } finally {
      await broken.close();
    }
  });

  it('does not mix the kinds: a picture is not a video, a video is not a voice note', async () => {
    const p = await signUp(t);
    expect((await upload(t, p, 'video', await makePng())).status).toBe(422);
    expect((await upload(t, p, 'audio', await makePng())).status).toBe(422);
    expect((await upload(t, p, 'image', mp4())).status).toBe(422);
    expect((await upload(t, p, 'video', ogg())).status).toBe(422);
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(300, 1)]);
    expect((await upload(t, p, 'video', heic)).status).toBe(422); // a phone photo is not a video
  });

  it('stops files that are too big for their kind', async () => {
    const p = await signUp(t);
    const bigVoice = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(5 * 1024 * 1024, 1)]);
    const res = await upload(t, p, 'audio', bigVoice);
    expect(res.status).toBe(413);
    expect(res.json.error.message).toMatch(/too large/i);
    const before = readdirSync(t.deps.config.uploadDir).length;
    await upload(t, p, 'audio', bigVoice);
    expect(readdirSync(t.deps.config.uploadDir).length).toBe(before); // nothing half-saved
  });
});

describe('who may upload and download', () => {
  it('needs a login, a kind, and a real multipart request', async () => {
    const p = await signUp(t);
    expect((await upload(t, null, 'image', await makePng())).status).toBe(401);
    expect((await t.app.inject({ method: 'POST', url: '/v1/uploads', headers: { authorization: `Bearer ${p.token}` } })).statusCode).toBe(400); // no kind
    expect((await t.app.inject({ method: 'POST', url: '/v1/uploads?kind=exe', headers: { authorization: `Bearer ${p.token}` } })).statusCode).toBe(400);
    const json = await t.app.inject({ method: 'POST', url: '/v1/uploads?kind=image', headers: { authorization: `Bearer ${p.token}`, 'content-type': 'application/json' }, payload: '{}' });
    expect(json.statusCode).toBe(400);
    const empty = await t.app.inject({ method: 'POST', url: '/v1/uploads?kind=image', headers: { authorization: `Bearer ${p.token}`, 'content-type': 'multipart/form-data; boundary=xyz' }, payload: '--xyz--\r\n' });
    expect(empty.statusCode).toBe(400);
  });

  it('serves nothing except files with our random names (no path tricks)', async () => {
    for (const url of [
      '/uploads/',
      '/uploads/..%2f..%2fetc%2fpasswd',
      '/uploads/%2e%2e/%2e%2e/etc/passwd',
      '/uploads/../package.json',
      '/uploads/abc.webp',
      `/uploads/${'g'.repeat(32)}.webp`,
      `/uploads/${'a'.repeat(32)}.svg`,
      `/uploads/${'a'.repeat(32)}.html`,
      `/uploads/${'a'.repeat(32)}.webp/extra`,
      '/uploads/.env',
    ]) {
      const res = await t.app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(404);
      expect(res.body, url).not.toMatch(/root:|"name"/);
    }
  });

  it('records who owns each file, and a person\'s files are removed when they delete their account', async () => {
    const p = await signUp(t);
    const q = await signUp(t);
    const mine = (await upload(t, p, 'image', await makePng())).json.url;
    expect((await p.call('PATCH', '/v1/me', { avatarUrl: mine })).json.avatarUrl).toBe(mine);
    expect((await q.call('PATCH', '/v1/me', { avatarUrl: mine })).status).toBe(422); // somebody else's file
    const name = mine.replace('/uploads/', '');
    expect(readdirSync(t.deps.config.uploadDir)).toContain(name);
    expect((await p.call('DELETE', '/v1/me')).status).toBe(200);
    expect(readdirSync(t.deps.config.uploadDir)).not.toContain(name);
    expect((await t.app.inject({ method: 'GET', url: mine })).statusCode).toBe(404);
  });

  it('limits how many files one person can upload per day', async () => {
    const p = await signUp(t);
    const png = await makePng(8, 8);
    let last = 201;
    for (let i = 0; i < 151 && last === 201; i++) last = (await upload(t, p, 'image', png)).status;
    expect(last).toBe(429);
  }, 60_000);
});
