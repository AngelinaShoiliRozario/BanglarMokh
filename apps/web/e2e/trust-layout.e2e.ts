import { apiAs, expect, expectNoSidewaysScroll, FEATURES_ON, lastReferenceToken, MEDIUM_PHONE, PHONE, pngFile, privatePhotoAs, SMALL_PHONE, staffAccount, staffCode, taxNumber, test, type Lang, type Screen } from './fixtures';

/**
 * Every new screen on every phone size and in every language: nothing may scroll sideways, no word may be missing (a raw key such as
 * "companyTrust.page.title" or "{{name}}" shows a missing word), and a picture of each screen is saved in test-results/shots.
 * These tests need the test server started with E2E_FEATURES=on.
 */
test.skip(!FEATURES_ON, 'needs the server started with E2E_FEATURES=on');
test.describe.configure({ mode: 'serial' });

const LANGS: Lang[] = ['en', 'bn', 'pt'];
const SIZES: Array<[string, Screen]> = [
  ['390', PHONE],
  ['360', MEDIUM_PHONE],
  ['320', SMALL_PHONE],
];

let companyId = '';
let referenceToken = '';

const photo = (name: string) => pngFile(name, 640, 420, [225, 215, 180]);

// This file uses people that no other browser test uses (Shafiq owns the company, Imran is the person, Nusrat has the waiting ID check), so what
// it leaves behind (a waiting check, a reference link) can never change the result of another file when the whole suite runs on one server.
test.describe('Screens of the checks and papers work', () => {
  test('setup: a company with its checks asked, a pending ID check for the team, and a reference link', async ({ windowOf }) => {
    const ownerWindow = await windowOf('shafiq');
    const owner = apiAs(ownerWindow);
    const existing = await owner<{ company: { id: string } | null }>('GET', '/v1/companies/mine');
    companyId =
      existing.company?.id ??
      (await owner<{ id: string }>('POST', '/v1/companies', { name: 'Layout Farm Lda', city: 'Alentejo', about: 'A farm made for the layout tests.', nipc: taxNumber(31) })).id;
    // One check waits (so the screen has a "Waiting for a checker" line) and the company is not "verified" yet if it was just made.
    await owner('POST', '/v1/companies/mine/checks', { kind: 'nipc' }).catch(() => undefined);

    // A person with an ID check that waits for the team.
    const nusrat = await windowOf('nusrat');
    const put = privatePhotoAs(nusrat);
    await apiAs(nusrat)('POST', '/v1/me/verification/id', { paper: 'residence_permit', number: 'R5544332', selfieFileId: await put('check', photo('s.png')), idFileId: await put('check', photo('p.png')) });

    // A reference link (the text message is written in the test server log).
    const person = apiAs(await windowOf('imran'));
    await person('POST', '/v1/me/work-history', { title: 'Receptionist', employer: 'Hotel Vista Lda', city: 'Porto', startMonth: '2022-05', endMonth: '2023-09' });
    const work = await person<{ history: Array<{ id: string; employer: string }> }>('GET', '/v1/me/work');
    const job = work.history.find((h) => h.employer === 'Hotel Vista Lda')!;
    await person('POST', '/v1/me/references', { workId: job.id, refereeName: 'Marta Reis', country: 'PT', number: '914 555 666' });
    for (let i = 0; i < 30 && !referenceToken; i += 1) {
      try {
        referenceToken = lastReferenceToken();
      } catch {
        await new Promise((done) => setTimeout(done, 100));
      }
    }
    expect(referenceToken).toBeTruthy();
  });

  for (const lang of LANGS) {
    for (const [width, screen] of SIZES) {
      test(`${lang}, ${width}px: person and company screens fit, with every word in place`, async ({ open }) => {
        const shots = (name: string) => `test-results/shots/${lang}-${width}-${name}.png`;
        const check = async (page: Awaited<ReturnType<typeof open>>, name: string) => {
          await expect(page.locator('main, [role="main"]').first()).toBeVisible();
          await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 4000 }).catch(() => undefined);
          await page.waitForLoadState('networkidle').catch(() => undefined);
          await expectNoSidewaysScroll(page);
          const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
          expect(text, `${name}: a word is missing`).not.toMatch(/\{\{|\b(?:checks|papers|companyTrust|common|notifications)\.[a-z][A-Za-z_]*(?:\.[A-Za-z_]+)*\b/);
          await page.screenshot({ path: shots(name), fullPage: true });
        };

        const person = await open('imran', { lang, screen });
        await person.goto('/profile/verify');
        await expect(person.getByRole('region').first()).toBeVisible();
        await check(person, 'my-checks');
        await person.goto('/profile/documents');
        await expect(person.getByRole('region').first()).toBeVisible();
        await check(person, 'my-papers');
        await person.goto(`/companies/${companyId}`);
        await expect(person.getByRole('heading', { level: 1 })).toBeVisible();
        await check(person, 'company-page');

        const owner = await open('shafiq', { lang, screen });
        await owner.goto('/company');
        await expect(owner.getByRole('region').first()).toBeVisible();
        await check(owner, 'company-home');
        await owner.goto('/company/checks');
        await expect(owner.getByRole('region').first()).toBeVisible();
        await check(owner, 'company-checks');
        await owner.goto('/company/papers');
        await expect(owner.getByRole('heading', { level: 1 })).toBeVisible();
        await check(owner, 'company-papers');
      });
    }
  }

  for (const lang of LANGS) {
    for (const [width, screen] of SIZES) {
      test(`${lang}, ${width}px: the sheets of the screens fit too (ID check, ask for a reference, add a paper)`, async ({ open }) => {
        const person = await open('imran', { lang, screen });
        const shots = (name: string) => `test-results/shots/${lang}-${width}-${name}.png`;
        const sheetCheck = async (name: string) => {
          const dialog = person.getByRole('dialog');
          await expect(dialog).toBeVisible();
          await person.waitForTimeout(350); // the sheet slides in
          await expectNoSidewaysScroll(person);
          const text = (await dialog.innerText()).replace(/\s+/g, ' ');
          expect(text, `${name}: a word is missing`).not.toMatch(/\{\{|\b(?:checks|papers|companyTrust|common)\.[a-z][A-Za-z_]*(?:\.[A-Za-z_]+)*\b/);
          const box = await dialog.boundingBox();
          expect(box!.width, `${name}: the sheet is wider than the screen`).toBeLessThanOrEqual(screen.width + 1);
          await person.screenshot({ path: shots(name) });
          await person.keyboard.press('Escape');
        };
        await person.goto('/profile/verify');
        await person.getByRole('region').nth(1).getByRole('button').first().click(); // the ID check card: its main button
        await sheetCheck('sheet-id-check');
        await person.getByRole('button', { name: /^(Ask someone|কাউকে|Pedir)/ }).first().click();
        await sheetCheck('sheet-ask-reference');
        await person.goto('/profile/documents');
        await person.getByRole('button').filter({ hasText: /^(Add|যোগ|Adicionar)/ }).first().click();
        await sheetCheck('sheet-add-paper');
      });
    }
  }

  for (const lang of LANGS) {
    test(`${lang}: the page of a boss who is asked for a reference fits on the smallest phone, in a window that is not logged in`, async ({ browser }) => {
      const context = await browser.newContext({ baseURL: `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}`, isMobile: true, hasTouch: true, viewport: SMALL_PHONE, deviceScaleFactor: 2 });
      try {
        const page = await context.newPage();
        await page.addInitScript((l) => localStorage.setItem('bm_lang', l), lang);
        await page.goto(`/r/${referenceToken}`);
        await expect(page.getByRole('button', { name: /^(Confirm|নিশ্চিত|Confirmar)/ }).first()).toBeVisible();
        await expectNoSidewaysScroll(page);
        const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
        expect(text).not.toMatch(/\{\{|\bchecks\.[a-z][A-Za-z_]*(?:\.[A-Za-z_]+)*\b/);
        await page.screenshot({ path: `test-results/shots/${lang}-320-reference-page.png`, fullPage: true });
      } finally {
        await context.close();
      }
    });
  }

  test('the team screen: login, the waiting list and one item fit on 390, 360 and 320 px (it is English only, on purpose)', async ({ browser }) => {
    const context = await browser.newContext({ baseURL: `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}`, isMobile: true, hasTouch: true, viewport: PHONE, deviceScaleFactor: 2 });
    try {
      const page = await context.newPage();
      await page.goto('/staff');
      await expect(page.getByRole('heading', { level: 1, name: 'Team screen' })).toBeVisible();
      for (const [width, screen] of SIZES) {
        await page.setViewportSize(screen);
        await expectNoSidewaysScroll(page);
        await page.screenshot({ path: `test-results/shots/en-${width}-staff-login.png`, fullPage: true });
      }
      await page.setViewportSize(PHONE);
      const account = staffAccount('e2eadmin');
      await page.getByLabel('Name').fill(account.username);
      await page.getByLabel('Password').fill(account.password);
      await page.getByLabel(/Code from the authenticator app/).fill(await staffCode('e2eadmin'));
      await page.getByRole('button', { name: 'Log in' }).click();
      await expect(page.getByText('e2eadmin · Admin')).toBeVisible();
      const row = page.getByRole('button', { name: /^Open: ID check – Nusrat/ });
      await expect(row).toBeVisible();
      for (const [width, screen] of SIZES) {
        await page.setViewportSize(screen);
        await expectNoSidewaysScroll(page);
        await page.screenshot({ path: `test-results/shots/en-${width}-staff-list.png`, fullPage: true });
      }
      await row.click();
      await expect(page.getByRole('heading', { level: 2, name: 'ID check' })).toBeVisible();
      await page.getByRole('button', { name: 'Show photo: Selfie' }).click();
      await expect(page.getByRole('img', { name: 'Selfie' })).toBeVisible();
      for (const [width, screen] of SIZES) {
        await page.setViewportSize(screen);
        await expectNoSidewaysScroll(page);
        await page.screenshot({ path: `test-results/shots/en-${width}-staff-item.png`, fullPage: true });
      }
      // The admin parts: the log and the list of accounts.
      await page.getByRole('button', { name: /Back to the list/ }).click();
      await page.getByRole('button', { name: 'Log', exact: true }).click();
      await expect(page.getByRole('region', { name: 'What the team did' })).toBeVisible();
      await expectNoSidewaysScroll(page);
      await page.screenshot({ path: 'test-results/shots/en-390-staff-log.png', fullPage: true });
      await page.getByRole('button', { name: 'Team', exact: true }).click();
      await expect(page.getByRole('region', { name: 'Accounts' })).toBeVisible();
      await expectNoSidewaysScroll(page);
      await page.screenshot({ path: 'test-results/shots/en-390-staff-team.png', fullPage: true });
    } finally {
      await context.close();
    }
  });
});
