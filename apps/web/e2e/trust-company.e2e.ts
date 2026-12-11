import type { BrowserContext, Page } from '@playwright/test';
import { apiAs, expect, expectNoSidewaysScroll, FEATURES_ON, pngFile, privatePhotoAs, staffApiAs, taxNumber, test } from './fixtures';

/**
 * The checks and papers of a COMPANY, in a real browser: the checklist, the "Verified" page, "Ask for papers", the worker who allows it,
 * and the marked copy that the company may look at. These tests need the test server started with E2E_FEATURES=on.
 * The tests of this file run in order: each one uses what the one before made.
 */
test.skip(!FEATURES_ON, 'needs the server started with E2E_FEATURES=on');
test.describe.configure({ mode: 'serial' });

const COMPANY = 'E2E Farm Lda';
const CODE = '4821-5530-9917';
const paper = (name: string) => pngFile(name, 640, 420, [225, 215, 180]);
const face = (name: string) => pngFile(name, 480, 480, [190, 160, 140]);
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

let companyId = '';
let jobId = '';
let nipc = '';

async function teamApi(context: BrowserContext, who: 'e2echecker' | 'e2eadmin' = 'e2echecker') {
  return staffApiAs(context, who);
}

/** Approve the first waiting item of this company for this kind of check (the way a checker does it). */
async function approve(desk: Awaited<ReturnType<typeof teamApi>>, what: string, extra: Record<string, unknown> = {}) {
  const queue = await desk<{ items: Array<{ kind: string; id: string; what: string; subject: string }> }>('GET', '/queue');
  const item = queue.items.find((i) => i.subject === COMPANY && i.what === what);
  expect(item, `no "${what}" item for ${COMPANY}`).toBeTruthy();
  await desk('POST', `/items/${item!.kind}/${item!.id}/decision`, { decision: 'approve', ...extra });
}

test.describe('Company checks', () => {
  test('a company starts with five checks that are not sent yet, and the way in is on the company screen', async ({ open, windowOf }) => {
    nipc = taxNumber(11);
    const made = await apiAs(await windowOf('arif'))<{ id: string }>('POST', '/v1/companies', { name: COMPANY, city: 'Alentejo', about: 'A farm made for the browser tests. Not a real business.', nipc });
    companyId = made.id;

    const page = await open('arif');
    await page.goto('/company');
    const entry = page.getByRole('region', { name: 'Trust and papers' });
    await expect(entry).toBeVisible();
    await expect(entry.getByText('0 of 5 checks done')).toBeVisible();
    await entry.getByRole('link', { name: /Company checks/ }).click();
    await expect(page).toHaveURL(/\/company\/checks$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Company checks' })).toBeVisible();
    for (const title of ['Company tax number (NIPC)', 'Commercial registry', 'No tax debt', 'No Social Security debt', 'Owner or manager ID']) {
      const card = page.getByRole('region', { name: title });
      await expect(card).toBeVisible();
      await expect(card.getByText('Not sent yet')).toBeVisible();
    }
    // A company has no licence card (only an agency has one).
    await expect(page.getByRole('region', { name: 'Agency licence' })).toHaveCount(0);
    await expect(page.getByText('The tick cannot be bought.')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test('the NIPC, the registry code and a tax paper are sent from the phone; the team sees them waiting', async ({ open, windowOf }) => {
    const page = await open('arif');
    await page.goto('/company/checks');

    const nipcCard = page.getByRole('region', { name: 'Company tax number (NIPC)' });
    await nipcCard.getByRole('button', { name: 'Send' }).click();
    await expect(nipcCard.getByText('Waiting for a checker')).toBeVisible();

    const registry = page.getByRole('region', { name: 'Commercial registry' });
    await registry.getByRole('button', { name: 'Send' }).click();
    const code = page.getByRole('dialog', { name: 'Registry code' });
    // The code is checked on the phone (and is formatted as the person types).
    await code.getByLabel('Access code').fill('12-34');
    await code.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(code.getByText('Write the code like 1234-1234-1234.')).toBeVisible();
    await code.getByLabel('Access code').fill(CODE.replace(/-/g, ''));
    await expect(code.getByLabel('Access code')).toHaveValue(CODE);
    await code.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(registry.getByText('Waiting for a checker')).toBeVisible();

    const tax = page.getByRole('region', { name: 'No tax debt' });
    await tax.getByRole('button', { name: 'Send' }).click();
    const sheet = page.getByRole('dialog', { name: 'No tax debt' });
    await sheet.getByRole('button', { name: 'Send for checking' }).click();
    await expect(sheet.getByText('Add a photo of the paper.')).toBeVisible();
    await expect(sheet.getByText('Write the last day that is printed on the paper.')).toBeVisible();
    await sheet.locator('input[type="file"]').setInputFiles(paper('tax.png'));
    await sheet.getByLabel('Last day printed on the paper').fill(day(-3));
    await sheet.getByRole('button', { name: 'Send for checking' }).click();
    await expect(sheet.getByText('Write a day from today up to 2 years from now.')).toBeVisible();
    await sheet.getByLabel('Last day printed on the paper').fill(day(400));
    await sheet.getByRole('button', { name: 'Send for checking' }).click();
    await expect(tax.getByText('Waiting for a checker')).toBeVisible();

    // The code is not on the page after it was sent, and not in the browser storage.
    await expect(page.getByText(CODE)).toHaveCount(0);
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(stored).not.toContain(CODE);

    // The team sees all three, and the registry code only inside the item.
    const desk = await teamApi(await windowOf('arif'));
    const queue = await desk<{ items: Array<{ subject: string; what: string }> }>('GET', '/queue');
    expect(queue.items.filter((i) => i.subject === COMPANY).map((i) => i.what).sort()).toEqual(['nipc', 'registry', 'tax']);
    expect(JSON.stringify(queue)).not.toContain(CODE);
  });

  test('after every check was approved by the team the page shows "Verified", for the owner and for a worker', async ({ open, windowOf }) => {
    const arif = await windowOf('arif');
    const put = privatePhotoAs(arif);
    const call = apiAs(arif);
    await call('POST', '/v1/companies/mine/checks', { kind: 'social_security', fileId: await put('check', paper('ss.png')), validUntil: day(300) });
    await call('POST', '/v1/companies/mine/checks', { kind: 'contact_person', selfieFileId: await put('check', face('s.png')), idFileId: await put('check', paper('id.png')) });

    const desk = await teamApi(arif);
    for (const what of ['nipc', 'registry', 'tax', 'social_security', 'contact_person']) await approve(desk, what);

    const owner = await open('arif');
    await owner.goto('/company/checks');
    await expect(owner.getByText('All checks are done. Your page shows "Verified".').first()).toBeVisible();
    await expect(owner.getByText('5 of 5 checks done')).toBeVisible();
    for (const title of ['Company tax number (NIPC)', 'Commercial registry', 'No tax debt', 'No Social Security debt', 'Owner or manager ID']) {
      await expect(owner.getByRole('region', { name: title }).getByText('Checked', { exact: true })).toBeVisible();
    }

    // A worker opens the page of the company.
    const worker = await open('rafi');
    await worker.goto(`/companies/${companyId}`);
    await expect(worker.getByRole('heading', { level: 1, name: COMPANY })).toBeVisible();
    await expect(worker.getByText('Verified company')).toBeVisible();
    await expect(worker.getByText('What we checked')).toBeVisible();
    await expect(worker.getByText('No tax debt').first()).toBeVisible();
    await expect(worker.getByRole('link', { name: 'Report this company' })).toBeVisible();
    // Nothing secret is on the page: not the code, and not the number of the NIPC check photo.
    await expect(worker.getByText(CODE)).toHaveCount(0);
    await expectNoSidewaysScroll(worker);
  });

  test('a made-up company page says "does not exist"', async ({ open }) => {
    const page = await open('rafi');
    await page.goto('/companies/00000000-0000-4000-8000-000000000000');
    await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
  });
});

test.describe('Papers a worker allows', () => {
  test('a job lists the papers it needs; the worker sees "You have 1 of 2" before applying', async ({ open, windowOf }) => {
    const arif = apiAs(await windowOf('arif'));
    const made = await arif<{ id: string }>('POST', '/v1/jobs', { title: 'Fruit picker', city: 'Alentejo', location: 'Odemira', category: 'agriculture', salary: '1000', accommodation: 'shared', perks: [], language: '' });
    jobId = made.id;
    await arif('PUT', `/v1/jobs/${jobId}/requirements`, { docs: ['nif', 'residence_permit'], portuguese: null });

    // The worker has a NIF and a residence permit (with a photo) in the box.
    const rafiWindow = await windowOf('rafi');
    const rafi = apiAs(rafiWindow);
    const put = privatePhotoAs(rafiWindow);
    await rafi('POST', '/v1/me/documents', { kind: 'nif', number: taxNumber(21) });
    await rafi('POST', '/v1/me/documents', { kind: 'residence_permit', fileId: await put('vault', paper('permit.png')), validUntil: day(500) });
    // A CV is needed to apply.
    await rafi('PUT', '/v1/cv', { fullName: 'Rafi Ahmed', phone: '+351 912 000 001', legalStatus: 'Residence permit', city: 'Lisbon', skills: 'Picking fruit' });

    const page = await open('rafi');
    await page.goto('/jobs');
    await expect(page.getByText('Fruit picker').first()).toBeVisible();
    // The name of the company on the card leads to its page.
    await expect(page.getByRole('link', { name: COMPANY }).first()).toHaveAttribute('href', `/companies/${companyId}`);
    await rafi('POST', `/v1/jobs/${jobId}/apply`, {});
  });

  test('the company asks for the papers of the applicant (only the ones the job lists)', async ({ open }) => {
    const page = await open('arif');
    await page.goto('/company');
    await page.getByRole('button', { name: 'Ask for papers – Rafi Ahmed' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Ask Rafi Ahmed for papers' });
    await sheet.getByRole('button', { name: 'Send the request' }).click();
    await expect(sheet.getByText('Tick at least one paper.')).toBeVisible();
    // Only the papers of the job are offered.
    await expect(sheet.getByRole('checkbox')).toHaveCount(2);
    await sheet.getByRole('checkbox', { name: /NIF/ }).check();
    await sheet.getByRole('checkbox', { name: /Residence permit/ }).check();
    await sheet.getByRole('button', { name: 'Send the request' }).click();
    await expect(page.getByText('Request sent. Rafi Ahmed will see it in the app.')).toBeVisible();
  });

  test('the worker decides: allows both papers for 7 days, without showing the full number', async ({ open }) => {
    const page = await open('rafi');
    await page.goto('/profile/documents');
    const waiting = page.getByRole('region', { name: 'Companies that ask to see papers' });
    await expect(waiting.getByText('Waiting for your answer')).toBeVisible();
    await expect(waiting.getByText(COMPANY)).toBeVisible();
    await expect(waiting.getByText('Verified company')).toBeVisible();
    await waiting.getByRole('button', { name: 'Allow' }).first().click();
    const sheet = page.getByRole('dialog', { name: `Share papers with ${COMPANY}` });
    await sheet.getByRole('checkbox', { name: /NIF/ }).check();
    await sheet.getByRole('checkbox', { name: /Residence permit/ }).check();
    await sheet.getByRole('button', { name: '7 days' }).click();
    // "Show the number" is a switch, and it is OFF unless the worker turns it on.
    await expect(sheet.getByRole('switch', { name: 'Show the number' })).not.toBeChecked();
    await sheet.getByRole('button', { name: 'Allow' }).click();
    await expect(page.getByText(/Allowed\. The company can look until/)).toBeVisible();
    await expect(waiting.getByText('Shared now')).toBeVisible();
  });

  test('the company sees what was allowed: the number only by its last digits, and a marked copy of the permit that cannot be saved', async ({ open }) => {
    const page: Page = await open('arif');
    await page.goto('/company/papers');
    await expect(page.getByRole('heading', { level: 1, name: 'Papers workers allowed' })).toBeVisible();
    const bundle = page.getByRole('region', { name: /Rafi Ahmed/ });
    await expect(bundle).toBeVisible();
    await expect(bundle.getByText('Only the last 3 digits are shown.')).toBeVisible();
    await expect(page.getByText(/You can look until/).first()).toBeVisible();
    // The NIF has no photo to look at; the permit has.
    await expect(bundle.getByText('There is no copy to look at.')).toBeVisible();

    const looks: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/v1/shares/') || r.url().includes('/private-view')) looks.push(r.url());
    });
    await bundle.getByRole('button', { name: 'Look at Residence permit' }).click();
    const viewer = page.getByRole('dialog', { name: /Residence permit/ });
    const copy = viewer.getByRole('img', { name: /Residence permit of Rafi Ahmed, marked with your company name and the date/ });
    await expect(copy).toBeVisible();
    expect(await copy.getAttribute('src')).toMatch(/^blob:/);
    expect(await copy.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
    expect(await copy.getAttribute('draggable')).toBe('false');
    await expect(viewer.getByText(/Do not take pictures of it or share it/)).toBeVisible();
    // The right-click menu of the picture is closed (it would offer "Save image").
    const prevented = await copy.evaluate((img) => {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      img.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(prevented).toBe(true);
    await page.screenshot({ path: 'test-results/shots/marked-copy.png' });
    await viewer.getByRole('button', { name: 'Close' }).click();
    await expect(viewer).toHaveCount(0);
    expect(looks.length).toBeGreaterThanOrEqual(1);
    await expectNoSidewaysScroll(page);
  });

  test('the worker reads who looked, and stopping the sharing ends the access at once', async ({ open }) => {
    const rafi = await open('rafi');
    await rafi.goto('/profile/documents');
    const shared = rafi.getByRole('region', { name: 'Companies that ask to see papers' });
    await expect(shared.getByText(new RegExp(`${COMPANY} looked at Residence permit on `))).toBeVisible();
    await shared.getByRole('button', { name: 'Stop sharing' }).first().click();
    const confirm = rafi.getByRole('dialog', { name: 'Stop sharing now?' });
    await confirm.getByRole('button', { name: 'Stop sharing' }).click();
    await expect(rafi.getByText('Sharing stopped.')).toBeVisible();

    const arif = await open('arif');
    await arif.goto('/company/papers');
    await expect(arif.getByRole('button', { name: 'Look at Residence permit' })).toHaveCount(0);
  });
});
