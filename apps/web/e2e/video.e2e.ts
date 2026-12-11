import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { apiAs, expect, expectNoSidewaysScroll, MEDIUM_PHONE, SMALL_PHONE, test, uploadAs } from './fixtures';

/**
 * Change 3, in a real Chrome: a tall box, a picture at once, auto-play without sound, only one video at a time, one sound button,
 * and a player with a thin line. The videos are made here with ffmpeg (the same tool the server uses), so no big file sits in the repo.
 */
const uploadDir = fileURLToPath(new URL('../.e2e-data/uploads', import.meta.url));
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
let folder = '';
const files = { tall: '', wide: '' };

/** A real video: H.264 and AAC like a phone, with a secret GPS place inside so we can see the server remove it. */
function makeVideo(path: string, size: string, seconds: number) {
  const made = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=15:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', 'baseline', '-c:a', 'aac', '-shortest', '-metadata', 'location=+38.7223-009.1393/SECRET-PLACE', '-metadata', 'title=SECRET-TITLE', path],
    { encoding: 'utf8' },
  );
  if (made.status !== 0) throw new Error(`ffmpeg failed: ${made.stderr}`);
}

test.skip(!hasFfmpeg, 'These tests need ffmpeg (the server needs it for videos too).');
test.beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'bm-e2e-video-'));
  files.tall = join(folder, 'tall.mp4');
  files.wide = join(folder, 'wide.mp4');
  makeVideo(files.tall, '270x480', 6); // 9:16, like a phone held upright
  makeVideo(files.wide, '480x270', 6); // 16:9
});
test.afterAll(() => rmSync(folder, { recursive: true, force: true }));

const playingCount = (page: Page) => page.evaluate(() => [...document.querySelectorAll('video')].filter((v) => !v.paused && !v.ended).length);
const mutedStates = (page: Page) => page.evaluate(() => [...document.querySelectorAll('video')].map((v) => v.muted));

/** Posts a video as this person, through the API (the screens are tested once below). Returns the post text so the test can find it. */
async function postVideo(context: BrowserContext, path: string, text: string) {
  const url = await uploadAs(context)('video', { name: 'phone.mp4', mimeType: 'video/mp4', buffer: readFileSync(path) });
  await apiAs(context)('POST', '/v1/posts', { kind: 'post', audience: 'public', text, media: [{ type: 'video', url }] });
  return url;
}

/**
 * Plays by itself from the first moment: the person's setting is "Always" (this Chrome cannot say whether it is on Wi-Fi), and the connection
 * is a fast one. A real Chrome guesses the speed of the network from what it saw, and a slow or busy test computer can look like a 3G phone;
 * the app (rightly) does not start a video by itself on 3G, so the test says what the connection is instead of leaving it to chance.
 */
const allowAutoplay = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem('bm_autoplay', 'always');
    Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ saveData: false, effectiveType: '4g', type: 'wifi', addEventListener() {}, removeEventListener() {} }) });
  });

const tileOf = (page: Page, text: string) => page.locator('article', { hasText: text }).first();
/** The box of a video. (Its <video> only exists once the box is near the screen, so the box is found by its link.) */
/**
 * Scrolls the box to the middle of the screen, so that most of the video is on screen. (A box that is only just inside the screen may show
 * too little of the video to start by itself, and that made this test fail by chance when the computer was busy.)
 */
const centerInView = (box: Locator) => box.evaluate((element) => element.scrollIntoView({ block: 'center' }));
const videoBoxOf = (page: Page, text: string) => tileOf(page, text).locator('a[href^="/video/"]').locator('xpath=..'); // (the link's name is in the person's language, so the address is used)

/**
 * Opens the full-screen player the way a person does: a tap on the video. The tap goes to the top-left of the box, because the middle of a
 * box that is not playing holds the Play button (that tap starts the video right there in the feed).
 */
const openPlayer = (page: Page, text: string) => tileOf(page, text).locator('a[href^="/video/"]').click({ position: { x: 24, y: 24 } });

test.describe('videos (change 3)', () => {
  // The tests share one signed-in window. After a failure the rest are skipped, so the report shows the real first problem.
  test.describe.configure({ mode: 'serial' });

  test('a phone video is posted through the screens: measured, cleaned of its GPS place, and shown in a tall box', async ({ open, windowOf }) => {
    const page = await open('rafi');
    await page.goto('/post/new');
    await page.getByRole('textbox', { name: 'Post text' }).fill('E2E posted video');
    await page.locator('input[type="file"][accept*="video"]').setInputFiles(files.tall);
    await expect(page.getByLabel('Selected video')).toBeVisible();
    await page.getByRole('banner').getByRole('button', { name: 'Post' }).click();
    await expect(page).toHaveURL(/\/$/);

    // The server measured it (the phone did not tell it the size) ...
    const call = apiAs(await windowOf('rafi'));
    const feed = await call<{ items: Array<{ text: string; media: Array<{ url: string; width: number | null; height: number | null; durationSec: number | null }> }> }>('GET', '/v1/feed');
    const post = feed.items.find((p) => p.text === 'E2E posted video');
    expect(post?.media[0]).toMatchObject({ width: 270, height: 480, durationSec: 6 });
    // ... and the stored file has no GPS place and no title.
    const stored = readFileSync(join(uploadDir, post!.media[0]!.url.replace('/uploads/', '')));
    expect(stored.includes(Buffer.from('SECRET-PLACE'))).toBe(false);
    expect(stored.includes(Buffer.from('SECRET-TITLE'))).toBe(false);
  });

  test('in the feed a 9:16 video gets a 4:5 box (390px wide, 488px tall) and does not move the page when it loads', async ({ open, windowOf }) => {
    await postVideo(await windowOf('rafi'), files.tall, 'E2E tall box');
    const page = await open('rafi');
    await page.goto('/');
    const box = videoBoxOf(page, 'E2E tall box');
    await expect(box).toBeVisible();
    const size = await box.boundingBox();
    expect(Math.round(size!.width)).toBe(390);
    expect(Math.round(size!.height)).toBe(488);
    await expectNoSidewaysScroll(page);
  });

  test('a wide video keeps its own shape (16:9 is 390px by 219px)', async ({ open, windowOf }) => {
    await postVideo(await windowOf('rafi'), files.wide, 'E2E wide box');
    const page = await open('rafi');
    await page.goto('/');
    const size = await videoBoxOf(page, 'E2E wide box').boundingBox();
    expect(Math.round(size!.width)).toBe(390);
    expect(Math.abs(Math.round(size!.height) - 219)).toBeLessThanOrEqual(1);
  });

  test('plays by itself without sound when it is on screen, and stops when it leaves; only one plays at a time', async ({ open, windowOf }) => {
    const context = await windowOf('rafi');
    await postVideo(context, files.tall, 'E2E first of two');
    await postVideo(context, files.tall, 'E2E second of two');
    const page = await open('rafi');
    await allowAutoplay(page);
    await page.goto('/');

    await centerInView(videoBoxOf(page, 'E2E second of two'));
    await expect.poll(() => playingCount(page)).toBe(1);
    expect(await mutedStates(page)).not.toContain(false); // no sound

    // Scroll down to the other video: the first one stops, the second one starts. Never two at once.
    await centerInView(videoBoxOf(page, 'E2E first of two'));
    await expect
      .poll(async () => (await playingCount(page)) === 1 && (await page.evaluate(() => [...document.querySelectorAll('video')].find((v) => !v.paused)?.closest('article')?.textContent?.includes('E2E first of two') ?? false)), { timeout: 20_000 })
      .toBe(true);
    for (let i = 0; i < 5; i += 1) {
      expect(await playingCount(page)).toBeLessThanOrEqual(1);
      await page.waitForTimeout(200);
    }

    // Scroll far away: nothing plays.
    await page.locator('main').first().evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect.poll(() => playingCount(page)).toBe(0);
  });

  test('one tap on the sound button turns sound on, and it stays on for the next video', async ({ open, windowOf }) => {
    const context = await windowOf('rafi');
    await postVideo(context, files.tall, 'E2E sound one');
    await postVideo(context, files.tall, 'E2E sound two');
    const page = await open('rafi');
    await allowAutoplay(page);
    await page.goto('/');
    const second = tileOf(page, 'E2E sound two');
    await centerInView(videoBoxOf(page, 'E2E sound two'));
    await expect.poll(() => playingCount(page)).toBe(1);
    await second.getByRole('button', { name: 'Turn sound on' }).click();
    await expect.poll(async () => (await second.locator('video').evaluate((v: HTMLVideoElement) => v.muted))).toBe(false);
    await expect(second.getByRole('button', { name: 'Mute' })).toBeVisible();

    // The next video starts with sound too.
    await centerInView(videoBoxOf(page, 'E2E sound one'));
    await expect.poll(async () => page.evaluate(() => [...document.querySelectorAll('video')].filter((v) => !v.paused).map((v) => v.muted))).toEqual([false]);
  });

  test('a video shows a thin 3px line while it plays', async ({ open, windowOf }) => {
    await postVideo(await windowOf('rafi'), files.tall, 'E2E thin line');
    const page = await open('rafi');
    await allowAutoplay(page);
    await page.goto('/');
    await centerInView(videoBoxOf(page, 'E2E thin line'));
    const line = videoBoxOf(page, 'E2E thin line').locator('div.h-\\[3px\\]');
    await expect(line).toBeVisible();
    expect(Math.round((await line.boundingBox())!.height)).toBe(3);
  });

  test('it never starts by itself in Data saver mode: a Play button shows, and a tap plays it', async ({ open, windowOf }) => {
    await postVideo(await windowOf('rafi'), files.tall, 'E2E data saver');
    const page = await open('rafi');
    await allowAutoplay(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ saveData: true, effectiveType: '4g', type: 'wifi', addEventListener() {}, removeEventListener() {} }) });
    });
    await page.goto('/');
    const tile = tileOf(page, 'E2E data saver');
    await centerInView(videoBoxOf(page, 'E2E data saver'));
    await page.waitForTimeout(800);
    expect(await playingCount(page)).toBe(0);
    await tile.getByRole('button', { name: 'Play video' }).click();
    await expect.poll(() => playingCount(page)).toBe(1);
  });

  test('"Never" in Settings is kept after a reload, and videos wait for a tap', async ({ open, windowOf }) => {
    await postVideo(await windowOf('rafi'), files.tall, 'E2E never');
    const page = await open('rafi');
    await page.goto('/settings');
    await page.getByRole('group', { name: 'Play videos by themselves' }).getByRole('button', { name: 'Never' }).click();
    await page.reload();
    await expect(page.getByRole('group', { name: 'Play videos by themselves' }).getByRole('button', { name: 'Never' })).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/');
    await centerInView(videoBoxOf(page, 'E2E never'));
    await page.waitForTimeout(800);
    expect(await playingCount(page)).toBe(0);
    await page.goto('/settings');
    await page.getByRole('group', { name: 'Play videos by themselves' }).getByRole('button', { name: 'Wi-Fi only' }).click(); // put it back
  });

  test('a tap on the video opens the player: no slider row, a thin line, tap to pause, and Report in the menu', async ({ open, windowOf }) => {
    await postVideo(await windowOf('rafi'), files.tall, 'E2E player');
    const page = await open('tanvir'); // somebody else: the writer sees "Delete" in the menu, not "Report"
    await page.goto('/');
    await openPlayer(page, 'E2E player');
    await expect(page).toHaveURL(/\/video\//);
    await expect(page.locator('input[type="range"]')).toHaveCount(0);
    const line = page.getByRole('slider', { name: 'Video position' });
    await expect(line).toBeVisible();
    // It starts at once (the person tapped to open it), without sound.
    await expect.poll(() => playingCount(page)).toBe(1);
    expect((await page.locator('video').evaluate((v: HTMLVideoElement) => v.muted))).toBe(true);
    // A tap on the video pauses it, another plays it.
    await page.getByRole('button', { name: 'Pause video' }).click();
    await expect.poll(() => playingCount(page)).toBe(0);
    await page.getByRole('button', { name: 'Play video' }).click();
    await expect.poll(() => playingCount(page)).toBe(1);
    // The thin line moves with the video, and a finger on it shows the time only while dragging.
    await expect.poll(async () => Number(await line.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(1);
    await expect(page.getByText(/^\d:\d\d \/ \d:\d\d$/)).toHaveCount(0);
    const box = (await line.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height - 2);
    // The menu has Report, and it opens the report screen.
    await page.getByRole('button', { name: 'Post options' }).click();
    await page.getByRole('button', { name: 'Report this post' }).click();
    await expect(page).toHaveURL(/\/report\?type=post/);
  });

  test('at the end it stops (no loop) and a replay sign shows', async ({ open, windowOf }) => {
    await postVideo(await windowOf('rafi'), files.tall, 'E2E replay');
    const page = await open('rafi');
    await page.goto('/');
    await openPlayer(page, 'E2E replay');
    await expect.poll(() => playingCount(page)).toBe(1);
    await page.locator('video').evaluate((v: HTMLVideoElement) => {
      v.currentTime = Math.max(0, v.duration - 0.3);
    });
    const replay = page.getByRole('button', { name: 'Play again' });
    await expect(replay).toBeVisible({ timeout: 15_000 });
    expect(await playingCount(page)).toBe(0);
    await page.waitForTimeout(600);
    expect(await playingCount(page)).toBe(0); // it did not start again by itself
    await replay.click();
    await expect.poll(() => playingCount(page)).toBe(1);
  });

  for (const screen of [MEDIUM_PHONE, SMALL_PHONE]) {
    test(`the feed video fits a ${screen.width}px screen in every language`, async ({ open, windowOf }, testInfo) => {
      await postVideo(await windowOf('rafi'), files.tall, `E2E fits ${screen.width}`);
      for (const lang of ['en', 'bn', 'pt'] as const) {
        const page = await open('rafi', { lang, screen });
        await page.goto('/');
        const box = videoBoxOf(page, `E2E fits ${screen.width}`);
        await expect(box).toBeVisible();
        const size = (await box.boundingBox())!;
        expect(Math.round(size.width)).toBe(screen.width);
        expect(Math.round(size.height)).toBe(Math.round(screen.width / 0.8));
        await expectNoSidewaysScroll(page);
        const brandName = page.locator('header a[href="/"] span.truncate').first();
        expect(await brandName.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true); // "BanglarMokh" is not cut off
        await page.screenshot({ path: testInfo.outputPath(`feed-video-${lang}-${screen.width}.png`) }); // to look at by eye
        await page.close();
      }
    });
  }
});
