import { apiAs, expect, expectNoSidewaysScroll, FEATURES_ON, lastReferenceToken, SMALL_PHONE, test } from './fixtures';

/**
 * References, in a real browser: a person asks a former boss from "My checks"; the boss gets a text with a link and answers on a page
 * that needs no account; the person sees the answer. These tests need the test server started with E2E_FEATURES=on.
 * The tests of this file run in order.
 */
test.skip(!FEATURES_ON, 'needs the server started with E2E_FEATURES=on');
test.describe.configure({ mode: 'serial' });

const EMPLOYER = 'Cafe Sol Lda';

/** The reference link is written in the (test) server log a moment after the message is "sent". */
async function newToken(before: string | null): Promise<string> {
  for (let i = 0; i < 30; i += 1) {
    try {
      const token = lastReferenceToken();
      if (token !== before) return token;
    } catch {
      /* the log has no link yet */
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error('The text message with the link did not arrive');
}

let firstToken = '';

test.describe('A reference', () => {
  test('a person asks a former boss from "My checks"; the form checks everything before it sends', async ({ open, windowOf }) => {
    const rafi = apiAs(await windowOf('rafi'));
    await rafi('POST', '/v1/me/work-history', { title: 'Waiter', employer: EMPLOYER, city: 'Lisbon', startMonth: '2024-01', endMonth: null });

    const page = await open('rafi');
    await page.goto('/profile/verify');
    const card = page.getByRole('region', { name: 'References' });
    await expect(card.getByText('0 of 2 confirmed')).toBeVisible();
    await card.getByRole('button', { name: 'Ask someone' }).click();
    const sheet = page.getByRole('dialog', { name: 'Ask for a reference' });

    await sheet.getByRole('button', { name: 'Send the message' }).click();
    await expect(sheet.getByText('Choose a job.')).toBeVisible();
    await expect(sheet.getByText('Write the name (at least 2 letters).')).toBeVisible();
    await expect(sheet.getByText('Write the phone number.')).toBeVisible();

    await sheet.getByRole('radio', { name: /Waiter/ }).click();
    await sheet.getByLabel('Name of the person').fill('Carlos Silva');
    await sheet.getByLabel('Phone number').fill('912 345 678');
    await expect(sheet.getByText('We use the number once, to send the message. We do not keep it.')).toBeVisible();
    await sheet.getByRole('button', { name: 'Send the message' }).click();
    await expect(page.getByText('Message sent.')).toBeVisible();
    const row = card.getByRole('listitem').filter({ hasText: 'Carlos Silva' });
    await expect(row).toBeVisible();
    await expect(row.getByText('Waiting for the answer')).toBeVisible();
    // The phone number of the boss is not shown back, and is not in the page.
    await expect(page.getByText(/912\s?345\s?678/)).toHaveCount(0);
    firstToken = await newToken(null);
    expect(firstToken.length).toBeGreaterThanOrEqual(20);
  });

  test('the boss opens the link with NO account: the page names the job, works in three languages, and asks for three true sentences', async ({ browser }) => {
    const context = await browser.newContext({ baseURL: `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}`, isMobile: true, hasTouch: true, viewport: SMALL_PHONE });
    try {
      const page = await context.newPage();
      const calls: string[] = [];
      page.on('request', (r) => {
        if (r.url().includes('/v1/')) calls.push(`${r.method()} ${new URL(r.url()).pathname}`);
      });
      await page.goto(`/r/${firstToken}`);
      await expect(page.getByRole('heading', { level: 1, name: 'Rafi Ahmed asked you to confirm a job' })).toBeVisible();
      await expect(page.getByText(`Waiter at ${EMPLOYER}`)).toBeVisible();
      expect(await page.locator('meta[name="robots"]').getAttribute('content')).toContain('noindex');
      // A stranger's page makes no call that needs a login.
      expect(calls.filter((c) => /\/v1\/(me|auth\/refresh)/.test(c))).toEqual([]);
      await expectNoSidewaysScroll(page);

      // Bangla, Portuguese and English: the heading changes, nothing scrolls sideways.
      // (The group is found by its buttons: its own label changes with the language.)
      const languages = page.getByRole('group').filter({ has: page.locator('button[lang="bn"]') });
      await languages.locator('button[lang="bn"]').click();
      await expect(languages.locator('button[lang="bn"]')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Rafi Ahmed');
      await expect(page.getByRole('heading', { level: 1 })).not.toContainText('asked you');
      await expectNoSidewaysScroll(page);
      await languages.locator('button[lang="pt"]').click();
      await expect(languages.locator('button[lang="pt"]')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Rafi Ahmed');
      await expect(page.getByRole('heading', { level: 1 })).not.toContainText('asked you');
      await expectNoSidewaysScroll(page);
      await languages.locator('button[lang="en"]').click();
      await expect(page.getByRole('heading', { level: 1, name: 'Rafi Ahmed asked you to confirm a job' })).toBeVisible();

      // Confirm needs a relation and the three sentences.
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(page.getByText('Choose how you know this person from work.')).toBeVisible();
      await page.getByRole('button', { name: 'Manager' }).click();
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(page.getByText('Tick all three sentences to confirm, or choose "No".')).toBeVisible();
      await page.getByLabel('I worked with Rafi Ahmed and I know them.').check();
      await page.getByLabel('The job and the dates above are right.').check();
      await page.getByLabel('I am not a family member of Rafi Ahmed.').check();
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(page.getByText('Thank you. Your answer was saved.')).toBeVisible();
      await expect(page.getByText('We keep only your answer. We do not keep your phone number.')).toBeVisible();

      // The same link, once answered, is "not working": nobody can answer twice or see the job again.
      await page.reload();
      await expect(page.getByRole('heading', { name: 'This link does not work any more' })).toBeVisible();
      await expect(page.getByText('Rafi Ahmed')).toHaveCount(0);
      const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie);
      expect(stored).not.toContain(firstToken);
    } finally {
      await context.close();
    }
  });

  test('the person sees the answer in "My checks" and in the bell, and the job is "confirmed"', async ({ open, windowOf }) => {
    const page = await open('rafi');
    await page.goto('/profile/verify');
    const card = page.getByRole('region', { name: 'References' });
    await expect(card.getByText('1 of 2 confirmed')).toBeVisible();
    await expect(card.getByText('Carlos Silva')).toBeVisible();
    await expect(card.getByText('Confirmed', { exact: true }).first()).toBeVisible();
    await expect(card.getByText('Manager')).toBeVisible();

    await page.goto('/notifications');
    await expect(page.getByText(`confirmed that you worked at ${EMPLOYER}.`)).toBeVisible();

    const work = await apiAs(await windowOf('rafi'))<{ history: Array<{ employer: string; confirmed: boolean }> }>('GET', '/v1/me/work');
    expect(work.history.find((h) => h.employer === EMPLOYER)?.confirmed).toBe(true);
  });

  test('a boss who says "No" is also heard, and the person reads "Said no"', async ({ open, windowOf, browser }) => {
    const rafi = apiAs(await windowOf('rafi'));
    await rafi('POST', '/v1/me/work-history', { title: 'Driver', employer: 'Transportes Mar Lda', city: 'Faro', startMonth: '2023-02', endMonth: '2023-12' });
    const work = await rafi<{ history: Array<{ id: string; employer: string }> }>('GET', '/v1/me/work');
    const job = work.history.find((h) => h.employer === 'Transportes Mar Lda')!;
    await rafi('POST', '/v1/me/references', { workId: job.id, refereeName: 'Ana Costa', country: 'PT', number: '913 222 111' });
    const token = await newToken(firstToken);

    const context = await browser.newContext({ baseURL: `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}`, isMobile: true, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto(`/r/${token}`);
      await page.getByRole('button', { name: 'No, I cannot confirm this' }).click();
      await expect(page.getByText('Thank you. Your answer was saved.')).toBeVisible();
    } finally {
      await context.close();
    }

    const mine = await open('rafi');
    await mine.goto('/profile/verify');
    const card = mine.getByRole('region', { name: 'References' });
    await expect(card.getByText('Ana Costa')).toBeVisible();
    await expect(card.getByText('Said no')).toBeVisible();
    // The "No" does not count: still 1 of 2.
    await expect(card.getByText('1 of 2 confirmed')).toBeVisible();
  });

  test('a made-up link looks exactly like an old one', async ({ browser }) => {
    const context = await browser.newContext({ baseURL: `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}`, isMobile: true, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto(`/r/${'z'.repeat(32)}`);
      await expect(page.getByRole('heading', { name: 'This link does not work any more' })).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
