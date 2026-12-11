import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { apiAs, expect, expectNoSidewaysScroll, PHONE, SMALL_PHONE, test } from './fixtures';

/**
 * Change 6, in a real Chrome: the profile is the CV. A person types the work part of the profile once, adds a job and a course,
 * opens the CV (Portuguese first), shares a private link, an employer who has no account opens it, and the person stops sharing.
 * Jannat is the person (a friend of Rafi and a stranger to Sumaiya), so the privacy rule of the work card can be seen from both sides.
 */

const WEB = `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}`;

const group = (page: Page, name: string) => page.getByRole('group', { name });

test.describe.configure({ mode: 'serial' });

test.describe('The profile is the CV', () => {
  test('types the work part of the profile once: trade, skills, a language, "open to work"', async ({ open }) => {
    const page = await open('jannat');
    await page.goto('/profile/edit');
    await expect(page.getByRole('heading', { name: 'Your work' })).toBeVisible();

    await page.getByLabel('Your trade').fill('Pastry cook');
    const skill = page.getByLabel('Skills', { exact: true });
    await skill.fill('Baking');
    await skill.press('Enter');
    await skill.fill('Cleaning');
    await skill.press('Enter');
    await expect(page.getByRole('list').filter({ hasText: 'Baking' }).getByText('Cleaning')).toBeVisible();

    await page.getByLabel('Language', { exact: true }).selectOption('Portuguese');
    await page.getByLabel('Level', { exact: true }).selectOption('a2');
    await page.getByRole('button', { name: 'Add a language' }).click();
    await expect(page.getByText('Portuguese · A2')).toBeVisible();

    await page.getByRole('switch', { name: 'Open to work' }).click();
    await expect(group(page, 'Who can see this?').getByRole('button', { name: 'Verified employers only' })).toHaveAttribute('aria-pressed', 'true');
    // The work card stays for friends until the person chooses otherwise.
    await expect(group(page, 'Who can see your work details?').getByRole('button', { name: 'Friends only' })).toHaveAttribute('aria-pressed', 'true');
    await expectNoSidewaysScroll(page);

    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page).toHaveURL('/profile');
    await expect(page.getByText('Pastry cook').first()).toBeVisible();
    await expect(page.getByText('Open to work', { exact: true })).toBeVisible();
    const overview = page.getByRole('region', { name: 'Overview' });
    await expect(overview.getByText('Portuguese · A2')).toBeVisible();
    await expect(overview.getByText('Baking')).toBeVisible();
    // The phone number is not on the profile, ever.
    await expect(overview.getByText('Private')).toBeVisible();
    // The phone check is the one tick this person earned, and it shows its date.
    await expect(page.getByRole('list', { name: 'Checks on this profile' })).toContainText('Phone');
    await expectNoSidewaysScroll(page);
  });

  test('adds a job and a course on the Work & CV tab', async ({ open }) => {
    const page = await open('jannat');
    await page.goto('/profile');
    await page.getByRole('button', { name: 'Work & CV' }).click();
    await expect(page.getByRole('link', { name: 'Open my CV' })).toHaveAttribute('href', '/cv');

    await page.getByRole('button', { name: 'Add a job' }).click();
    const jobSheet = page.getByRole('dialog', { name: 'Add a job' });
    await jobSheet.getByRole('button', { name: 'Save' }).click();
    await expect(jobSheet.getByText('Write the job title (at least 2 letters).')).toBeVisible();
    await jobSheet.getByLabel('Job title').fill('Pastry helper');
    await jobSheet.getByLabel('Company or employer').fill('Pastelaria Sol');
    await jobSheet.getByLabel('City (optional)').fill('Lisbon');
    await jobSheet.getByLabel('From (month)').fill('2024-03');
    await jobSheet.getByRole('switch', { name: 'I still work here' }).click();
    await jobSheet.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit job: Pastry helper' })).toContainText('Pastelaria Sol');
    await expect(page.getByRole('button', { name: 'Edit job: Pastry helper' })).toContainText('Mar 2024 – now');

    await page.getByRole('button', { name: 'Add training or a licence' }).click();
    const courseSheet = page.getByRole('dialog', { name: 'Add training or a licence' });
    await courseSheet.getByLabel('Name').fill('HACCP');
    await courseSheet.getByLabel('Given by (optional)').fill('ACT Lisbon');
    await courseSheet.getByLabel('Year (optional)').fill('2024');
    await courseSheet.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('button', { name: 'Edit: HACCP' })).toContainText('ACT Lisbon');
    await expectNoSidewaysScroll(page);
  });

  test('the CV is made from the profile, in Portuguese first, and can be English or Bangla; the phone is only there when typed', async ({ open }) => {
    const page = await open('jannat');
    await page.goto('/cv');
    const preview = page.getByRole('region', { name: 'Preview of your CV' });
    const paper = preview.getByRole('article');

    await expect(paper).toHaveAttribute('lang', 'pt');
    await expect(paper.getByRole('heading', { name: 'Experiência profissional' })).toBeVisible();
    await expect(paper.getByRole('heading', { name: 'Formação e licenças' })).toBeVisible();
    await expect(paper).toContainText('Pastry cook');
    await expect(paper).toContainText('Pastelaria Sol');
    await expect(paper).toContainText('atualmente');
    await expect(paper).toContainText('Português · A2');
    await expect(paper).toContainText('Contacto através do banglarmokh');
    await expect(paper.getByRole('img', { name: 'Leia o código para verificar este CV' })).toBeVisible();
    await expectNoSidewaysScroll(page);

    await page.getByRole('button', { name: 'English' }).click();
    await expect(paper.getByRole('heading', { name: 'Work experience' })).toBeVisible();
    await expect(paper).toContainText('Contact through banglarmokh');

    await page.getByRole('button', { name: 'বাংলা' }).click();
    await expect(paper).toHaveAttribute('lang', 'bn');
    await expect(paper.getByRole('heading', { name: 'কাজের অভিজ্ঞতা' })).toBeVisible();
    await expect(paper).toContainText('পর্তুগিজ');
    await page.screenshot({ path: test.info().outputPath('cv-bangla-390.png'), fullPage: true });

    // The number the person types is on this paper only.
    await page.getByRole('button', { name: 'Português' }).click();
    await page.getByRole('switch', { name: 'Show a phone number' }).click();
    await page.getByLabel('Phone number on the CV').fill('call me');
    await expect(page.getByRole('alert').filter({ hasText: 'Write a phone number' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Share a private link' })).toBeDisabled();
    await page.getByLabel('Phone number on the CV').fill('+351 912 345 678');
    await expect(paper).toContainText('+351 912 345 678');
    await page.getByRole('switch', { name: 'Show a phone number' }).click();
    await expect(paper).not.toContainText('+351 912 345 678');
  });

  test('the CV also fits the smallest phone, in every CV language, without sideways scroll', async ({ open }) => {
    const page = await open('jannat', { screen: SMALL_PHONE });
    await page.goto('/cv');
    await expect(page.getByRole('region', { name: 'Preview of your CV' }).getByRole('article')).toBeVisible();
    for (const name of ['Português', 'English', 'বাংলা']) {
      await page.getByRole('button', { name }).click();
      await expect(page.getByRole('region', { name: 'Preview of your CV' }).getByRole('article')).toBeVisible();
      await expectNoSidewaysScroll(page);
    }
    await page.getByRole('button', { name: 'Share a private link' }).click();
    await expect(page.getByRole('dialog', { name: 'Share your CV' })).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test('"Download PDF" prints only the CV, in the language of the CV, on one A4 page, with none of the app around it', async ({ open }, testInfo) => {
    const page = await open('jannat');
    await page.goto('/cv');
    await expect(page.getByRole('region', { name: 'Preview of your CV' }).getByRole('article')).toBeVisible();

    // The print window is asked for by the button (the browser's own "Save as PDF" is the way to make the file).
    await page.evaluate(() => {
      (window as unknown as { __printed: number }).__printed = 0;
      window.print = () => {
        (window as unknown as { __printed: number }).__printed += 1;
      };
    });
    await page.getByRole('button', { name: 'Download PDF' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);

    // What the printer gets: the page in "print" mode.
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#root')).toBeHidden();
    await expect(page.locator('.cv-print')).toBeVisible();
    const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
    const dir = mkdtempSync(join(tmpdir(), 'bm-cv-'));
    const file = join(dir, 'cv.pdf');
    writeFileSync(file, pdf);
    await testInfo.attach('cv.pdf', { path: file, contentType: 'application/pdf' });

    expect(execFileSync('pdfinfo', [file]).toString()).toMatch(/Pages:\s+1\b/);
    const text = execFileSync('pdftotext', ['-layout', file, '-']).toString();
    // the headings are printed in capital letters
    expect(text.toUpperCase()).toContain('EXPERIÊNCIA PROFISSIONAL');
    expect(text).toContain('Pastry cook');
    expect(text).toContain('Pastelaria Sol');
    // not a word of the app: no buttons, no tab names, no menu
    for (const app of ['Share a private link', 'Download PDF', 'My CV', 'Preview', 'Links you shared', 'Português English']) expect(text).not.toContain(app);
    await page.emulateMedia({ media: 'screen' });
  });
});

test.describe('A private link', () => {
  let address = '';

  test('is made for 1 day, shown ONCE with WhatsApp, copy and a QR code, and opens for an employer who has no account', async ({ open, browser, windowOf }) => {
    const me = await apiAs(await windowOf('jannat'))<{ name: string }>('GET', '/v1/me');
    const page = await open('jannat');
    await page.goto('/cv');
    await page.getByRole('switch', { name: 'Show my photo' }).click();
    await page.getByRole('button', { name: 'Share a private link' }).click();
    const sheet = page.getByRole('dialog', { name: 'Share your CV' });
    await sheet.getByRole('button', { name: '1 day' }).click();
    await sheet.getByRole('button', { name: 'Make the link' }).click();

    const field = sheet.locator('input[readonly]');
    await expect(field).toBeVisible();
    address = await field.inputValue();
    expect(address).toMatch(new RegExp(`^${WEB}/c/[A-Za-z0-9_-]{32}$`));
    await expect(sheet.getByRole('img', { name: 'QR code of your private CV link' })).toBeVisible();
    await expect(sheet.getByRole('link', { name: 'Send on WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=/);
    await expect(sheet).toContainText('This address is shown only once.');
    await expectNoSidewaysScroll(page);
    await sheet.getByRole('button', { name: 'Done' }).click();

    // The address is not on the page any more: the server keeps only a hash of it.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator(`input[value="${address}"]`)).toHaveCount(0);
    expect(await page.content()).not.toContain(address.split('/c/')[1]);

    // An employer with a clean browser (no login, no cookies) opens it.
    const employer = await browser.newContext({ baseURL: WEB, viewport: PHONE, isMobile: true, hasTouch: true });
    try {
      const seen = await employer.newPage();
      const calls: string[] = [];
      seen.on('request', (r) => calls.push(new URL(r.url()).pathname));
      const response = seen.waitForResponse((r) => r.url().includes('/v1/public/cv/'));
      await seen.goto(address);
      const api = await response;
      expect(api.status()).toBe(200);
      expect(api.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');
      await expect(seen.getByRole('heading', { level: 1, name: `${me.name} shared this CV with you.` })).toBeVisible();
      const paper = seen.getByRole('article').first();
      await expect(paper).toHaveAttribute('lang', 'pt');
      await expect(paper).toContainText('Experiência profissional');
      await expect(paper).toContainText('Pastry cook');
      // no phone number (the person typed none for this link) and no way into the app
      await expect(paper).toContainText('Contacto através do banglarmokh');
      await expect(seen.getByRole('navigation', { name: 'Main menu' })).toHaveCount(0);
      await expect(seen.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow, noarchive');
      await expect(seen.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
      await expect(seen).toHaveTitle('A CV shared with you');
      await expectNoSidewaysScroll(seen);
      // Nothing that needs a login was asked for.
      expect(calls.filter((p) => p.startsWith('/v1/') && !p.startsWith('/v1/public/'))).toEqual([]);
      await seen.screenshot({ path: test.info().outputPath('public-cv-390.png'), fullPage: true });
    } finally {
      await employer.close();
    }
  });

  test('counts the opening, and "Stop sharing" kills the link at once', async ({ open, browser }) => {
    const page = await open('jannat');
    await page.goto('/cv');
    const links = page.getByRole('region', { name: 'Links you shared' });
    await expect(links).toContainText('Opened 1 time');
    await page.getByRole('button', { name: 'Stop sharing the Português link' }).click();
    const ask = page.getByRole('dialog', { name: 'Stop sharing this link?' });
    await expect(ask).toContainText('This link does not work any more');
    await ask.getByRole('button', { name: 'Stop sharing' }).click();
    await expect(links).toContainText('Stopped');
    await expect(links.getByRole('button', { name: /Stop sharing/ })).toHaveCount(0);

    const employer = await browser.newContext({ baseURL: WEB, viewport: PHONE, isMobile: true });
    try {
      const seen = await employer.newPage();
      const response = seen.waitForResponse((r) => r.url().includes('/v1/public/cv/'));
      await seen.goto(address);
      expect((await response).status()).toBe(404);
      await expect(seen.getByRole('heading', { name: 'This link does not work any more' })).toBeVisible();
      await expect(seen.getByRole('article')).toHaveCount(0);
    } finally {
      await employer.close();
    }
  });

  test('a made-up link looks exactly like a stopped one (nobody can tell which links are real)', async ({ browser }) => {
    const employer = await browser.newContext({ baseURL: WEB, viewport: PHONE });
    try {
      const real = await employer.request.get(`${WEB}/v1/public/cv/${address.split('/c/')[1]}`);
      const fake = await employer.request.get(`${WEB}/v1/public/cv/${'z'.repeat(32)}`);
      expect(real.status()).toBe(404);
      expect(fake.status()).toBe(404);
      expect(await real.text()).toBe(await fake.text());
      expect(fake.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');
    } finally {
      await employer.close();
    }
  });

  test('the QR code opens a small page with only the name and the checks, for anybody', async ({ open, browser, windowOf }) => {
    const page = await open('jannat');
    await page.goto('/cv');
    const qr = page.getByRole('region', { name: 'Preview of your CV' }).getByRole('img', { name: 'Leia o código para verificar este CV' });
    await expect(qr).toBeVisible();
    // the code in the QR is the one the server made for this person
    const call = apiAs(await windowOf('jannat'));
    const doc = await call<{ trustCode: string; name: string }>('GET', '/v1/me/cv-document?lang=pt&tick=1');
    expect(doc.trustCode).toMatch(/^[A-Za-z0-9_-]{20,}$/);

    const stranger = await browser.newContext({ baseURL: WEB, viewport: PHONE, isMobile: true });
    try {
      const seen = await stranger.newPage();
      await seen.goto(`/v/${doc.trustCode}`);
      await expect(seen.getByRole('heading', { level: 1, name: `Checks on ${doc.name}` })).toBeVisible();
      const items = seen.getByRole('listitem');
      await expect(items).toHaveCount(1);
      await expect(items.first()).toContainText('Phone');
      await expect(seen.getByText(/Never pay money to get a job/)).toBeVisible();
      // never a phone number, a paper or a photo
      const body = (await seen.locator('body').innerText()).replace(/\s+/g, ' ');
      expect(body).not.toMatch(/\+?\d[\d ]{8,}/);
      expect(await seen.locator('img').count()).toBeLessThanOrEqual(1); // only the logo
      await expect(seen.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow, noarchive');
      await expectNoSidewaysScroll(seen);

      const unknown = await seen.goto(`/v/${'z'.repeat(32)}`);
      expect(unknown?.status()).toBe(200); // the page itself is the app; the answer inside says "does not exist"
      await expect(seen.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
    } finally {
      await stranger.close();
    }
  });

  test('"Make a new QR code" asks first, and then the old QR page stops working while the new code works', async ({ open, browser, windowOf }) => {
    const page = await open('jannat');
    const call = apiAs(await windowOf('jannat'));
    const before = await call<{ trustCode: string }>('GET', '/v1/me/cv-document?lang=pt&tick=1');
    await page.goto('/cv');
    await page.getByRole('button', { name: 'Make a new QR code' }).click();
    const dialog = page.getByRole('dialog', { name: 'Make a new QR code?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Make a new code' }).click();
    await expect(page.getByText('Done. The old QR codes stopped working.')).toBeVisible();
    const after = await call<{ trustCode: string }>('GET', '/v1/me/cv-document?lang=pt&tick=1');
    expect(after.trustCode).not.toBe(before.trustCode);

    // whoever kept the old QR sees one plain sentence, and the new QR works
    const stranger = await browser.newContext({ baseURL: WEB, viewport: PHONE, isMobile: true });
    try {
      const seen = await stranger.newPage();
      await seen.goto(`/v/${before.trustCode}`);
      await expect(seen.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
      await seen.goto(`/v/${after.trustCode}`);
      await expect(seen.getByRole('heading', { level: 1, name: /^Checks on / })).toBeVisible();
    } finally {
      await stranger.close();
    }
  });

  test('robots.txt keeps the private addresses (CV links, QR pages, reference links, the team screen) out of search engines', async ({ browser }) => {
    const context = await browser.newContext({ baseURL: WEB });
    try {
      const res = await context.request.get(`${WEB}/robots.txt`);
      expect(res.status()).toBe(200);
      const text = await res.text();
      expect(text).toContain('Disallow: /c/');
      expect(text).toContain('Disallow: /v/');
      expect(text).toContain('Disallow: /r/');
      expect(text).toContain('Disallow: /staff');
    } finally {
      await context.close();
    }
  });
});

test.describe('Who sees the work card', () => {
  test('a friend sees it, a stranger does not, and it opens to everybody only when the person says so', async ({ open, windowOf }) => {
    const owner = apiAs(await windowOf('jannat'));
    const me = await owner<{ id: string }>('GET', '/v1/me');

    // Rafi is a friend of Jannat: the Work & CV tab is there, with the job.
    const friend = await open('rafi');
    await friend.goto(`/u/${me.id}`);
    await expect(friend.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(friend.getByText('Pastry cook').first()).toBeVisible();
    await friend.getByRole('button', { name: 'Work & CV' }).click();
    await expect(friend.getByText('Pastry helper')).toBeVisible();
    await expect(friend.getByRole('button', { name: 'Add a job' })).toHaveCount(0);
    await expect(friend.getByRole('link', { name: 'Open my CV' })).toHaveCount(0);
    await friend.close();

    // Sumaiya is a stranger: she sees the name, the city and the phone check, and nothing of the work card.
    const stranger = await open('sumaiya');
    const callAsStranger = apiAs(await windowOf('sumaiya'));
    const work = await callAsStranger<{ history: unknown[]; training: unknown[] }>('GET', `/v1/users/${me.id}/work`);
    expect(work).toEqual({ history: [], training: [] });
    await stranger.goto(`/u/${me.id}`);
    await expect(stranger.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(stranger.getByText('Pastry cook')).toHaveCount(0);
    await expect(stranger.getByRole('button', { name: 'Work & CV' })).toHaveCount(0);
    await expect(stranger.getByRole('list', { name: 'Checks on this profile' })).toContainText('Phone');
    await expect(stranger.getByText(/Open to work/)).toHaveCount(0);

    // The person opens the work card to everybody: now the stranger sees it. Then it is closed again.
    await owner('PATCH', '/v1/me', { workVisibility: 'everyone' });
    await stranger.reload();
    await expect(stranger.getByText('Pastry cook').first()).toBeVisible();
    await stranger.getByRole('button', { name: 'Work & CV' }).click();
    await expect(stranger.getByText('Pastry helper')).toBeVisible();
    // "Open to work" has its own switch: it was for verified employers only, so the stranger still does not see it.
    await expect(stranger.getByText(/Open to work/)).toHaveCount(0);
    await owner('PATCH', '/v1/me', { workVisibility: 'friends' });
    await stranger.reload();
    await expect(stranger.getByText('Pastry cook')).toHaveCount(0);
  });
});
