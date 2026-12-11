import { apiAs, expect, FEATURES_ON, test } from './fixtures';

/**
 * The default install: every part of the checks and papers work is switched OFF. A person must see nothing of it, and the
 * server must answer "not found" to every part, as if it did not exist. These tests run only on the normal test server
 * (without E2E_FEATURES=on).
 */
test.skip(FEATURES_ON, 'this is for the normal server, where every switch is off');

test.describe('With every switch off', () => {
  test('the profile has no "Checks and papers" card and the two screens say "not open yet"', async ({ open }) => {
    const page = await open('rafi');
    await page.goto('/profile');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Checks and papers' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'My checks' })).toHaveCount(0);

    await page.goto('/profile/verify');
    await expect(page.getByText('Checks are not open yet')).toBeVisible();
    await page.goto('/profile/documents');
    await expect(page.getByText('My papers are not open yet')).toBeVisible();
  });

  test('the company screens show nothing about checks, papers or "Ask for papers"', async ({ open, windowOf }) => {
    const mine = await apiAs(await windowOf('rahim'))<{ company: { id: string } | null }>('GET', '/v1/companies/mine');
    expect(mine.company).toBeTruthy();
    const page = await open('rahim');
    await page.goto('/company');
    // The home of a company has no level-1 heading: wait for the name of the company.
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Trust and papers' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Ask for papers/ })).toHaveCount(0);

    await page.goto('/company/checks');
    await expect(page.getByText('Company checks are not open yet')).toBeVisible();
    await page.goto('/company/papers');
    await expect(page.getByText('This is not open yet')).toBeVisible();
    // The page of a company does not exist for anybody.
    await page.goto(`/companies/${mine.company!.id}`);
    await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
  });

  test('job cards do not link to a company page', async ({ open }) => {
    const page = await open('rafi');
    await page.goto('/jobs');
    // A real job card is there (with the name of its company as plain text) ...
    await expect(page.getByText('Demo Fresh Farms Lda').first()).toBeVisible();
    // ... but the name does not lead to a page of the company, because that page does not exist while the switch is off.
    await expect(page.locator('a[href^="/companies/"]')).toHaveCount(0);
  });

  test('the server answers "not found" to every part, as if it did not exist', async ({ windowOf, request }) => {
    const call = apiAs(await windowOf('rafi'));
    expect(await call('GET', '/v1/features')).toEqual({ verification: false, privateDocuments: false, companyChecks: false, references: false });

    const context = await windowOf('rafi');
    const base = `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}`;
    const probe = async (method: 'GET' | 'POST', path: string, data?: unknown) => {
      const tokenResponse = await context.request.post(`${base}/v1/auth/refresh`, { headers: { Origin: base } });
      const { accessToken } = (await tokenResponse.json()) as { accessToken: string };
      return (await context.request.fetch(`${base}${path}`, { method, data: data as object | undefined, headers: { Origin: base, Authorization: `Bearer ${accessToken}` } })).status();
    };
    for (const path of ['/v1/me/documents', '/v1/me/document-requests', '/v1/me/verification', '/v1/me/references', '/v1/companies/mine/checks', '/v1/companies/mine/shared-papers', '/v1/staff/queue']) {
      expect(await probe('GET', path), path).toBe(404);
    }
    // Nobody can try to log in to the team screen: there is no such door.
    const login = await request.post(`${base}/v1/staff/login`, { data: { username: 'maria', password: 'a-long-password-1', code: '123456' }, headers: { Origin: base } });
    expect(login.status()).toBe(404);
    const reference = await request.get(`${base}/v1/public/references/${'q'.repeat(32)}`, { headers: { Origin: base } });
    expect(reference.status()).toBe(404);
  });

  test('the team screen opens, but cannot log anybody in', async ({ browser }) => {
    const context = await browser.newContext({ baseURL: `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}`, isMobile: true, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto('/staff');
      await expect(page.getByRole('heading', { level: 1, name: 'Team screen' })).toBeVisible();
      await page.getByLabel('Name').fill('maria');
      await page.getByLabel('Password').fill('a-long-password-1');
      await page.getByLabel(/Code from the authenticator app/).fill('123456');
      await page.getByRole('button', { name: 'Log in' }).click();
      await expect(page.getByRole('alert')).toHaveText('The name, the password or the code is not right.');
    } finally {
      await context.close();
    }
  });
});
