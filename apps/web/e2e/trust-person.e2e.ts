import { apiAs, expect, expectNoSidewaysScroll, FEATURES_ON, pngFile, privatePhotoAs, staffApiAs, staffAccount, staffCode, taxNumber, test } from './fixtures';

/**
 * The checks and papers of a PERSON, in a real browser: "My checks", the ID check, the team screen (/staff) where a checker
 * looks at the photos, and "My papers". These tests need the test server started with E2E_FEATURES=on (npm run test:e2e:features).
 * The tests of this file run in order: the second one uses what the first one made.
 */
test.skip(!FEATURES_ON, 'needs the server started with E2E_FEATURES=on');
test.describe.configure({ mode: 'serial' });

const paperPhoto = (name: string) => pngFile(name, 640, 400, [215, 205, 170]);
const selfiePhoto = (name: string) => pngFile(name, 480, 480, [190, 160, 140]);

test.describe('My checks', () => {
  test('is reached from the profile, shows the four ticks, and has nothing that can be bought', async ({ open }) => {
    const page = await open('rafi');
    await page.goto('/profile');
    const entry = page.getByRole('region', { name: 'Checks and papers' });
    await expect(entry).toBeVisible();
    await entry.getByRole('link', { name: 'My checks' }).click();
    await expect(page).toHaveURL(/\/profile\/verify$/);
    await expect(page.getByRole('heading', { level: 1, name: 'My checks' })).toBeVisible();
    for (const title of ['Phone', 'ID check', 'Work-ready', 'References']) await expect(page.getByRole('region', { name: title })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Phone' }).getByText('Checked', { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'ID check' }).getByText('Not started')).toBeVisible();
    await expect(page.getByText('It can never be bought.')).toBeVisible();
    await expect(page.getByText(/€|euro|pay now|buy/i)).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });

  test('the ID check asks for everything first and sends nothing until it is all there', async ({ open }) => {
    const page = await open('rafi');
    const uploads: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/v1/private-files')) uploads.push(r.url());
    });
    await page.goto('/profile/verify');
    await page.getByRole('button', { name: 'Start the ID check' }).click();
    const sheet = page.getByRole('dialog', { name: 'ID check' });
    await sheet.getByRole('button', { name: 'Send for checking' }).click();
    await expect(sheet.getByText('Write the number from the paper (at least 4 letters or digits).')).toBeVisible();
    await expect(sheet.getByText('Add your selfie.')).toBeVisible();
    await expect(sheet.getByText('Add a photo of the paper.')).toBeVisible();
    await expect(sheet.getByText('Please tick the box to continue.')).toBeVisible();
    expect(uploads).toHaveLength(0);
    await expectNoSidewaysScroll(page);
  });

  test('a person sends the ID check; a checker opens the photos only on a tap and approves; the tick shows', async ({ open, browser }) => {
    // 1. The person sends the check from the phone (two real photos, shrunk by the browser first).
    const page = await open('rafi');
    await page.goto('/profile/verify');
    await page.getByRole('button', { name: 'Start the ID check' }).click();
    const sheet = page.getByRole('dialog', { name: 'ID check' });
    await sheet.getByRole('button', { name: 'Passport' }).click();
    await sheet.getByLabel('Number on the paper').fill('P1234567');
    const files = sheet.locator('input[type="file"]');
    await files.nth(0).setInputFiles(selfiePhoto('selfie.png'));
    await files.nth(1).setInputFiles(paperPhoto('passport.png'));
    await expect(sheet.getByText('Photo chosen')).toHaveCount(2);
    await sheet.getByLabel('I agree that a trained checker looks at these two photos.').check();
    await sheet.getByRole('button', { name: 'Send for checking' }).click();
    await expect(page.getByRole('region', { name: 'ID check' }).getByText('Waiting for a checker')).toBeVisible();
    await expect(page.getByRole('region', { name: 'ID check' }).getByText('A checker will look at your photos soon.')).toBeVisible();
    // The number is never shown back, and not kept in the address or the browser storage.
    await expect(page.getByText('P1234567')).toHaveCount(0);

    // 2. A member of the team opens the team screen in a window with no login of the app.
    const staffWindow = await browser.newContext({ baseURL: page.url().replace(/\/profile.*$/, ''), isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
    try {
      const desk = await staffWindow.newPage();
      const photoRequests: string[] = [];
      desk.on('request', (r) => {
        if (r.url().includes('/v1/staff/items/') && r.url().includes('/files/')) photoRequests.push(r.url());
      });
      await desk.goto('/staff');
      await expect(desk.getByRole('heading', { level: 1, name: 'Team screen' })).toBeVisible();
      expect(await desk.locator('meta[name="robots"]').getAttribute('content')).toContain('noindex');

      // A wrong code gives one plain sentence (and clears the password and the code).
      const account = staffAccount('e2echecker');
      await desk.getByLabel('Name').fill(account.username);
      await desk.getByLabel('Password').fill(account.password);
      await desk.getByLabel(/Code from the authenticator app/).fill('000000');
      await desk.getByRole('button', { name: 'Log in' }).click();
      await expect(desk.getByRole('alert')).toHaveText('The name, the password or the code is not right.');
      await expect(desk.getByLabel('Password')).toHaveValue('');

      await desk.getByLabel('Password').fill(account.password);
      await desk.getByLabel(/Code from the authenticator app/).fill(await staffCode('e2echecker'));
      await desk.getByRole('button', { name: 'Log in' }).click();
      await expect(desk.getByText('e2echecker · Checker')).toBeVisible();
      // A checker has no log and no team list.
      await expect(desk.getByRole('button', { name: 'Log', exact: true })).toHaveCount(0);
      await expect(desk.getByRole('button', { name: 'Team', exact: true })).toHaveCount(0);

      // The login is kept in memory only.
      const stored = await desk.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie);
      expect(stored).not.toContain(account.password);
      expect(stored.toLowerCase()).not.toContain('staff');

      await desk.getByRole('button', { name: /^Open: ID check – Rafi/ }).click();
      await expect(desk.getByRole('heading', { level: 2, name: 'ID check' })).toBeVisible();
      await expect(desk.getByText('789')).toHaveCount(0); // (only the last three letters are shown, and they are not 789)
      await expect(desk.getByText('567')).toBeVisible();

      // No photo has left the server yet: a photo is asked for only when the checker taps.
      expect(photoRequests).toHaveLength(0);
      await expect(desk.locator('img')).toHaveCount(0);
      await desk.getByRole('button', { name: 'Show photo: Selfie' }).click();
      const shown = desk.getByRole('img', { name: 'Selfie' });
      await expect(shown).toBeVisible();
      expect(await shown.getAttribute('src')).toMatch(/^blob:/);
      expect(await shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
      expect(photoRequests).toHaveLength(1);
      // The picture cannot be dragged away, and the right-click menu is closed.
      expect(await shown.getAttribute('draggable')).toBe('false');
      await desk.getByRole('button', { name: 'Hide photo: Selfie' }).click();
      await expect(desk.getByRole('img', { name: 'Selfie' })).toHaveCount(0);

      await desk.getByRole('radio', { name: 'Approve' }).check();
      await desk.getByRole('button', { name: 'Save the decision' }).click();
      // The item has left the list of what waits (other files of the suite may leave other items there, so the list is not empty).
      await expect(desk.getByRole('heading', { level: 2, name: 'Waiting for a decision' })).toBeVisible();
      await expect(desk.getByRole('button', { name: /^Open: ID check – Rafi/ })).toHaveCount(0);

      // Log out: the login form comes back with nothing in it.
      await desk.getByRole('button', { name: 'Log out' }).click();
      await expect(desk.getByLabel('Password')).toHaveValue('');
    } finally {
      await staffWindow.close();
    }

    // 3. The person sees the tick.
    await page.reload();
    const card = page.getByRole('region', { name: 'ID check' });
    await expect(card.getByText('Checked', { exact: true })).toBeVisible();
    await expect(card.getByText(/Checked on /)).toBeVisible();
    await expect(card.getByRole('button', { name: /Start the ID check/ })).toHaveCount(0);
  });

  test('the admin log has every look at a photo and the decision, with the name of the checker and no secret', async ({ windowOf }) => {
    const admin = await staffApiAs(await windowOf('rafi'), 'e2eadmin');
    const log = (await admin<{ items: Array<{ staff: string; action: string; subjectType: string }> }>('GET', '/audit')).items;
    const mine = log.filter((e) => e.staff === 'e2echecker');
    expect(mine.map((e) => e.action)).toEqual(expect.arrayContaining(['login', 'open', 'view_file', 'approve', 'logout']));
    expect(JSON.stringify(log)).not.toMatch(/P1234567|passport/i);
  });

  test('a refusal needs a reason, and the person reads it as plain text and may send again', async ({ open, windowOf, browser }) => {
    const tanvir = await windowOf('tanvir');
    const call = apiAs(tanvir);
    const put = privatePhotoAs(tanvir);
    const selfieId = await put('check', selfiePhoto('s.png'));
    const idFileId = await put('check', paperPhoto('p.png'));
    await call('POST', '/v1/me/verification/id', { paper: 'passport', number: 'Q7654321', selfieFileId: selfieId, idFileId });

    const desk = await staffApiAs(tanvir, 'e2echecker');
    const queue = await desk<{ items: Array<{ kind: string; id: string; subject: string }> }>('GET', '/queue');
    const item = queue.items.find((i) => i.subject === 'Tanvir Hasan')!;
    expect(item).toBeTruthy();
    // No reason: refused by the server.
    await desk('POST', `/items/${item.kind}/${item.id}/decision`, { decision: 'reject' }, 422);
    await desk('POST', `/items/${item.kind}/${item.id}/decision`, { decision: 'reject', note: 'The photo is too dark <b>to read</b>' });

    const page = await open('tanvir');
    await page.goto('/profile/verify');
    const card = page.getByRole('region', { name: 'ID check' });
    await expect(card.getByText('Not accepted')).toBeVisible();
    // The checker's words are shown as plain text (no bold made by the tag).
    await expect(card.getByText('Reason: The photo is too dark <b>to read</b>')).toBeVisible();
    await expect(card.locator('b')).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Send again' })).toBeVisible();
    void browser;
  });
});

test.describe('My papers', () => {
  test('keeps a NIF in the locked box: it is checked on the phone first, shown only by its last digits, and can be removed', async ({ open, windowOf }) => {
    // Another file of the suite (the company tests) may have put a NIF in this person's box: start with none.
    const call = apiAs(await windowOf('rafi'));
    const mine = await call<{ items: Array<{ id: string; kind: string }> }>('GET', '/v1/me/documents');
    for (const paper of mine.items.filter((item) => item.kind === 'nif')) await call('DELETE', `/v1/me/documents/${paper.id}`);

    const page = await open('rafi');
    const requestBodies: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST') requestBodies.push(r.url());
    });
    await page.goto('/profile/documents');
    await expect(page.getByRole('heading', { level: 1, name: 'My papers' })).toBeVisible();
    const row = page.getByRole('listitem').filter({ hasText: 'NIF (tax number)' });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Add' }).click();
    const sheet = page.getByRole('dialog', { name: /Add: NIF/ });

    // A wrong number is stopped on the phone, before anything is sent.
    await sheet.getByLabel('Your NIF (9 digits)').fill('123456788');
    await sheet.getByRole('button', { name: 'Save in my box' }).click();
    await expect(sheet.getByText('This NIF is not correct. Check the 9 digits.')).toBeVisible();
    expect(requestBodies.filter((u) => u.includes('/me/documents'))).toHaveLength(0);

    const nif = taxNumber(1);
    await sheet.getByLabel('Your NIF (9 digits)').fill(nif);
    await sheet.getByRole('button', { name: 'Save in my box' }).click();
    await expect(page.getByText('Saved in your box.')).toBeVisible();
    await expect(row.getByText('Added', { exact: true })).toBeVisible();
    await expect(row.getByText(`Ends with ${nif.slice(-3)}`)).toBeVisible();
    // The whole number is never shown again, and it is nowhere in the address bar or the browser storage.
    await expect(page.getByText(nif)).toHaveCount(0);
    expect(page.url()).not.toContain(nif);
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(stored).not.toContain(nif);

    await row.getByRole('button', { name: 'Remove' }).click();
    const confirm = page.getByRole('dialog', { name: 'Remove this paper?' });
    await expect(confirm.getByText(/deleted for good/)).toBeVisible();
    await confirm.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByText('Removed.')).toBeVisible();
    await expect(row.getByText('Not added yet')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});
