import { expect, expectNoSidewaysScroll, MEDIUM_PHONE, SMALL_PHONE, test } from './fixtures';

test.describe('the bottom bar and Community (change 1)', () => {
  test('one bar with five buttons, and no tabs at the top', async ({ open }) => {
    const page = await open();
    await page.goto('/');
    const bar = page.getByRole('navigation', { name: 'Main menu' });
    await expect(bar.getByRole('link')).toHaveCount(5);
    for (const name of ['Home', 'Community', 'Chat', 'Jobs', 'Services']) await expect(bar.getByRole('link', { name })).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    // The old big "+ Post" button is gone.
    await expect(page.getByRole('link', { name: /^post$/i })).toHaveCount(0);
  });

  test('Community holds Friends and Groups, and the side is kept in the address', async ({ open }) => {
    const page = await open();
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: /Community/ }).click();
    await expect(page).toHaveURL(/\/community/);
    await expect(page.getByRole('heading', { name: 'Community', level: 1 })).toBeVisible();
    const switcher = page.getByRole('group', { name: 'Friends or Groups' });
    await expect(switcher.getByRole('button', { name: /Friends/ })).toHaveAttribute('aria-pressed', 'true');
    await switcher.getByRole('button', { name: 'Groups' }).click();
    await expect(page).toHaveURL(/view=groups/);
    await expect(page.getByText('Bangladeshis in Lisbon').first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole('group', { name: 'Friends or Groups' }).getByRole('button', { name: 'Groups' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('the old addresses still work and keep ?tab=', async ({ open }) => {
    const page = await open();
    await page.goto('/friends?tab=suggestions');
    await expect(page).toHaveURL(/\/community\?(?=.*view=friends)(?=.*tab=suggestions)/);
    await page.goto('/groups');
    await expect(page).toHaveURL(/\/community\?view=groups/);
  });

  test('Jobs and Services open with the same bar', async ({ open }) => {
    const page = await open();
    await page.goto('/');
    const bar = page.getByRole('navigation', { name: 'Main menu' });
    await bar.getByRole('link', { name: /Jobs/ }).click();
    await expect(page).toHaveURL(/\/jobs/);
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('link', { name: /Jobs/ })).toHaveAttribute('aria-current', 'page');
    await bar.getByRole('link', { name: /Services/ }).click();
    await expect(page).toHaveURL(/\/services/);
    await expect(bar.getByRole('link', { name: /Services/ })).toHaveAttribute('aria-current', 'page');
  });

  test('the thin top row folds away when you scroll down and comes back when you scroll up', async ({ open }) => {
    const page = await open();
    await page.goto('/');
    const headerBox = () => page.locator('header').first().evaluate((el) => el.parentElement!.getBoundingClientRect().height);
    await expect.poll(headerBox).toBeGreaterThan(50);
    for (let i = 0; i < 8; i++) {
      await page.locator('main').first().evaluate((el) => el.scrollBy(0, 140));
      await page.waitForTimeout(80);
    }
    await expect.poll(headerBox).toBe(0);
    for (let i = 0; i < 4; i++) {
      await page.locator('main').first().evaluate((el) => el.scrollBy(0, -140));
      await page.waitForTimeout(80);
    }
    await expect.poll(headerBox).toBeGreaterThan(50);
  });

  for (const [lang, screen] of [
    ['en', SMALL_PHONE],
    ['pt', SMALL_PHONE],
    ['bn', SMALL_PHONE],
    ['pt', MEDIUM_PHONE],
  ] as const) {
    test(`the bar words stay apart and nothing scrolls sideways (${lang}, ${screen.width}px)`, async ({ open }) => {
      const page = await open('rafi', { lang, screen });
      for (const path of ['/', '/community', '/safety']) {
        await page.goto(path);
        await expect(page.locator('main').first()).toBeVisible();
        await expectNoSidewaysScroll(page);
      }
      await page.goto('/');
      const gaps = await page.getByRole('navigation').last().evaluate((nav) => {
        const labels = [...nav.querySelectorAll('a')].map((a) => a.querySelector(':scope > span.whitespace-nowrap')!.getBoundingClientRect());
        return labels.slice(1).map((r, i) => r.left - labels[i]!.right);
      });
      for (const gap of gaps) expect(gap, 'two bar words touch').toBeGreaterThanOrEqual(3);
    });
  }
});

test.describe('the Home feed (change 2)', () => {
  test('order: post box, story cards, one safety line, then the posts. No filter chips.', async ({ open }) => {
    const page = await open();
    await page.goto('/');
    const composer = page.getByRole('region', { name: 'Create a post' });
    const stories = page.getByRole('link', { name: 'Create story' });
    const notice = page.getByRole('complementary', { name: 'Safety notice' });
    const firstPost = page.locator('article').first();
    await expect(firstPost).toBeVisible();
    const y = async (l: typeof composer) => (await l.boundingBox())!.y;
    const order = [await y(composer), await y(stories), await y(notice), await y(firstPost)];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    await expect(page.getByRole('button', { name: 'All Feed' })).toHaveCount(0);
  });

  test('story cards are tall (100 by 160) and the first one is "Create story"', async ({ open }) => {
    const page = await open();
    await page.goto('/');
    const create = page.getByRole('link', { name: 'Create story' });
    await expect(create).toHaveAttribute('href', '/story/new');
    const box = (await create.boundingBox())!;
    expect(Math.round(box.width)).toBe(100);
    expect(Math.round(box.height)).toBe(160);
    await expect(page.getByRole('link', { name: 'Your story' })).toBeVisible();
    // About three and a half cards show, so the row clearly scrolls sideways.
    const cards = page.locator('ul li a[href^="/stories/"], ul li a[href="/story/new"]');
    const visible = await cards.evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().left < window.innerWidth - 20).length);
    expect(visible).toBeGreaterThanOrEqual(3);
  });

  test('the scam warning is one short line with a link to the Safety page', async ({ open }) => {
    const page = await open();
    await page.goto('/');
    const notice = page.getByRole('complementary', { name: 'Safety notice' });
    await expect(notice).toContainText('Never pay for a job or a visa');
    // It cannot be closed.
    await expect(notice.getByRole('button')).toHaveCount(0);
    await notice.getByRole('link', { name: /Learn more/ }).click();
    await expect(page).toHaveURL(/\/safety$/);
    await expect(page.getByRole('heading', { name: 'Stay safe from scams', level: 1 })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Five safety rules' }).getByRole('listitem')).toHaveCount(5);
    await expect(page.getByText('Already paid?')).toBeVisible();
  });
});
