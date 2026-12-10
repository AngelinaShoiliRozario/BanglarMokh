import type { Page } from '@playwright/test';
import { apiAs, expect, expectNoSidewaysScroll, pngFile, SMALL_PHONE, test } from './fixtures';

/**
 * Change 5, in a real Chrome: tags in posts, photos that are sent as soon as they are picked, and the one search page.
 * The demo data (apps/api/src/db/seed.ts) gives the search something to find: #job and #aima used by two people, a #room post with and
 * without photos, a Bangla tag (ঘর), and a friends-only post of Imran. Each test that writes something uses its own words.
 */

const GHOR = String.fromCodePoint(0x998, 0x9b0); // the Bangla word for "home" (ঘর), also a tag in the demo data

const box = (page: Page) => page.getByRole('searchbox', { name: 'Search' });
const tabs = (page: Page) => page.getByRole('group', { name: 'Kind of result' });

/** Counts the calls to the search API, so a test can say "nothing was asked". */
function watchSearchCalls(page: Page): { count: () => number; words: () => string[] } {
  const calls: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/v1/search/')) calls.push(url.searchParams.get('q') ?? '');
  });
  return { count: () => calls.length, words: () => [...calls] };
}

test.describe('Posts with tags and photos', () => {
  test('writes a post with a tag from a link, sends 3 photos as they are picked, removes one, posts, and then finds the post by its tag', async ({ open }) => {
    const page = await open('rafi');
    // Letters only. A long run of digits can look like a card number, and then the server (rightly) refuses the post: the test would fail by chance.
    const word = `zebra${Date.now().toString(36).replace(/[0-9]/g, (d) => 'qrstuvwxyz'.charAt(Number(d)))}`;
    const calls = watchSearchCalls(page);

    // The shortcut buttons of Home open this address: the tag is already chosen.
    await page.goto('/post/new?tag=anjos');
    const chosen = page.getByRole('list', { name: 'Tags of this post' });
    await expect(chosen.getByRole('button', { name: 'Remove tag anjos' })).toBeVisible();

    await page.getByRole('textbox', { name: 'Post text' }).fill(`Looking at a flat near Anjos, ${word}. Message me.`);
    await page.locator('input[type="file"][accept*="image"]').setInputFiles([
      pngFile('one.png', 1200, 800, [30, 120, 90]),
      pngFile('two.png', 800, 1000, [200, 90, 60]),
      pngFile('three.png', 1000, 1000, [60, 90, 200]),
    ]);
    await expect(page.getByText(/^3 of \d+ photos$/)).toBeVisible();
    // The warning about papers in photos is on the screen with the photos.
    await expect(page.getByText('Do not show passport, residence card, tax or bank papers in a photo.', { exact: false })).toBeVisible();
    // Every photo is sent while the person is still writing. When all three are ready the "sending" line is gone.
    await expect(page.getByRole('status').filter({ hasText: /Sending photos/ })).toHaveCount(0, { timeout: 20_000 });

    // Tap the second photo, then "Remove".
    await page.getByRole('button', { name: 'Photo 2 of 3: choose what to do' }).click();
    const menu = page.getByRole('dialog', { name: 'This photo' });
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByText(/^2 of \d+ photos$/)).toBeVisible();
    await expectNoSidewaysScroll(page);

    await page.getByRole('banner').getByRole('button', { name: 'Post', exact: true }).click();
    await expect(page).toHaveURL('/');
    const onHome = page.locator('article', { hasText: word });
    await expect(onHome).toBeVisible();
    await expect(onHome.locator('img[alt^="Photo"]')).toHaveCount(2);

    // The new post is found on the page of its tag, with both photos, and by its words.
    await page.goto('/search');
    await box(page).fill('#anjos');
    await expect(page.getByRole('heading', { level: 2, name: '#anjos' })).toBeVisible();
    await expect(page.getByText('1 post', { exact: true })).toBeVisible();
    const found = page.locator('article', { hasText: word });
    await expect(found.locator('img[alt^="Photo"]')).toHaveCount(2);
    expect(calls.words()).toContain('#anjos');

    await box(page).fill(word);
    await expect(tabs(page)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Posts' })).toBeVisible();
    await expect(page.locator('article', { hasText: word })).toBeVisible();
  });

  test('a help question needs a tag: the Post button waits until there is one, and a suggestion works without typing', async ({ open }) => {
    const page = await open('rafi');
    await page.goto('/post/new?kind=help');
    await page.getByRole('textbox', { name: 'Post text' }).fill('Where can I renew my residence card? I need the papers list.');
    const post = page.getByRole('banner').getByRole('button', { name: 'Post', exact: true });
    await expect(post).toBeDisabled();
    // The starter tags are offered from the first moment (the tap way needs no English keyboard).
    await page.getByRole('list', { name: 'Suggested tags' }).getByRole('button', { name: /^#aima/ }).click();
    await expect(page.getByRole('list', { name: 'Tags of this post' }).getByRole('button', { name: 'Remove tag aima' })).toBeVisible();
    await expect(post).toBeEnabled();
  });

  test('refuses a tag that could be a phone number or a scam word, and keeps what was typed', async ({ open }) => {
    const page = await open('rafi');
    await page.goto('/post/new');
    const tag = page.getByRole('textbox', { name: 'Add a tag' });
    await tag.fill('912345678');
    await tag.press('Enter');
    await expect(page.getByText('Do not write a long number in a tag. It can be a phone number.')).toBeVisible();
    await expect(tag).toHaveValue('912345678');
    await tag.fill('fakevisa');
    await tag.press('Enter');
    await expect(page.getByText('This word cannot be used as a tag.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Tags of this post' })).toHaveCount(0);
  });
});

test.describe('The search page', () => {
  test('the home view shows trending tags; a tag opens its page with Report, and Back returns', async ({ open }) => {
    const page = await open('rafi');
    await page.goto('/search');
    await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeAttached();
    await expect(box(page)).toBeFocused();
    const trending = page.getByRole('region', { name: /Trending now/ });
    await expect(trending).toBeVisible();

    // #job was used by two different people (Shafiq and Imran).
    await trending.getByRole('link', { name: /#job/ }).click();
    await expect(page).toHaveURL(/\/search\?q=%23job$/);
    await expect(page.getByRole('heading', { level: 2, name: '#job' })).toBeVisible();
    await expect(page.getByText('2 posts', { exact: true })).toBeVisible();
    await expect(page.locator('article')).toHaveCount(2);
    await expect(tabs(page)).toHaveCount(0); // a tag page is only about posts
    await expect(box(page)).toHaveValue('#job');

    await page.getByRole('link', { name: 'Report this tag' }).click();
    await expect(page).toHaveURL(/\/report\?type=tag&id=/);
    await expect(page.getByRole('heading', { name: 'Report this tag' })).toBeVisible();
    await expect(page.getByText('You are reporting a tag.')).toBeVisible();

    await page.goBack();
    await expect(page.getByRole('heading', { level: 2, name: '#job' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('region', { name: /Trending now/ })).toBeVisible();
    await expect(box(page)).toHaveValue('');
  });

  test('one letter asks nothing; words are searched after a short wait; Enter remembers the search on this phone', async ({ open }) => {
    const page = await open('rafi');
    const calls = watchSearchCalls(page);
    await page.goto('/search');

    await box(page).pressSequentially('r');
    await page.waitForTimeout(700);
    expect(calls.count()).toBe(0);
    await expect(tabs(page)).toHaveCount(0);

    // Typing "oom" quickly: one question for the whole word, not one for each letter.
    await box(page).pressSequentially('oom', { delay: 40 });
    await expect(tabs(page)).toBeVisible();
    await expect(page).toHaveURL(/\/search\?q=room$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Posts' })).toBeVisible();
    expect(calls.words().filter((w) => w === 'r' || w === 'ro')).toEqual([]);

    await box(page).press('Enter');
    const remembered = await page.evaluate(() => JSON.parse(localStorage.getItem('bm_recent_searches') ?? '[]') as string[]);
    expect(remembered[0]).toBe('room');

    // Back on the empty search, the recent search is listed, kept on this phone only.
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Recent searches' }).getByRole('button', { name: 'room', exact: true })).toBeVisible();
    await expect(page.getByText('Recent searches stay only on this phone.')).toBeVisible();
  });

  test('the Photos filter keeps only posts with photos, shows a chip, and the chip removes it', async ({ open }) => {
    const page = await open('rafi');
    await page.goto('/search?q=room&tab=posts');
    await expect(page.locator('article', { hasText: 'A room is free near Martim Moniz' })).toBeVisible();
    await expect(page.locator('article', { hasText: 'The room near Martim Moniz' })).toBeVisible();

    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await sheet.getByRole('button', { name: 'Photos', exact: true }).click();
    // The green button says how many posts will show, before anything changes.
    const show = sheet.getByRole('button', { name: /^Show \d+ posts?$/ });
    await expect(show).toBeVisible();
    await expect(page.locator('article', { hasText: 'A room is free near Martim Moniz' })).toBeVisible();
    await show.click();

    await expect(page).toHaveURL(/type=photos/);
    await expect(page.getByRole('button', { name: 'Remove filter: Photos' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeVisible();
    await expect(page.locator('article', { hasText: 'A room is free near Martim Moniz' })).toHaveCount(0);
    await expect(page.locator('article', { hasText: 'The room near Martim Moniz' })).toBeVisible();

    await page.getByRole('button', { name: 'Remove filter: Photos' }).click();
    await expect(page).not.toHaveURL(/type=/);
    await expect(page.locator('article', { hasText: 'A room is free near Martim Moniz' })).toBeVisible();
  });

  test('a Bangla tag works end to end, and the whole page reads in Bangla', async ({ open }) => {
    const page = await open('rafi', { lang: 'bn' });
    await page.goto(`/search?q=${encodeURIComponent(`#${GHOR}`)}`);
    await expect(page.getByRole('heading', { level: 1, name: 'খুঁজুন' })).toBeAttached();
    await expect(page.getByRole('heading', { level: 2, name: `#${GHOR}` })).toBeVisible();
    await expect(page.locator('article', { hasText: 'Martim Moniz' })).toBeVisible();
    // The same tag written with a capital or with "#" typed by hand is the same tag.
    await page.getByRole('searchbox').fill(`#${GHOR}`);
    await expect(page.getByRole('heading', { level: 2, name: `#${GHOR}` })).toBeVisible();
  });

  test('the page reads in Portuguese', async ({ open }) => {
    const page = await open('rafi', { lang: 'pt' });
    await page.goto('/search');
    await expect(page.getByRole('heading', { level: 1, name: 'Pesquisar' })).toBeAttached();
    await expect(page.getByRole('region', { name: /Em destaque agora/ })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Pesquisar' }).fill('papers');
    await expect(page.getByRole('group', { name: 'Tipo de resultado' })).toBeVisible();
  });

  test('the tabs, the filters sheet and a tag page fit the smallest phone, with no sideways scroll', async ({ open }) => {
    const page = await open('rafi', { screen: SMALL_PHONE });
    await page.goto('/search');
    await expectNoSidewaysScroll(page);

    await page.goto('/search?q=work&tab=jobs&city=Alentejo&housing=1');
    await expect(page.getByRole('button', { name: /^Filters \(2\)$/ })).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: /^Filters/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await expect(sheet).toBeVisible();
    await expectNoSidewaysScroll(page);
    // Everything the finger must hit in the sheet is at least 44 px high (a switch counts with the whole row around it).
    const small = await sheet.evaluate((root) =>
      [...root.querySelectorAll<HTMLElement>('button, select')]
        .map((el) => ({ el, area: el.getAttribute('role') === 'switch' ? (el.closest('label') ?? el) : el }))
        .filter(({ area }) => area.getBoundingClientRect().height > 0 && area.getBoundingClientRect().height < 43.5)
        .map(({ el }) => el.getAttribute('aria-label') ?? el.textContent),
    );
    expect(small).toEqual([]);
    await page.keyboard.press('Escape');

    await page.goto('/search?q=%23job');
    await expect(page.getByRole('heading', { level: 2, name: '#job' })).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});

test.describe('What a person may see in search', () => {
  test('a friends-only post is found by a friend and not by a stranger (by words, and on the tag page)', async ({ open, windowOf }) => {
    // Letters only: a tag with 7 or more digits is refused on purpose (it could be a phone number).
    const word = `quokka${Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 8)}`;
    await apiAs(await windowOf('rafi'))('POST', '/v1/posts', { kind: 'post', audience: 'friends', tags: [word], text: `Friends only: a spare ticket, ${word}.` });

    // Tanvir is Rafi's friend: found.
    const friend = await open('tanvir');
    await friend.goto(`/search?q=${word}&tab=posts`);
    await expect(friend.locator('article', { hasText: word })).toBeVisible();
    await friend.goto(`/search?q=${encodeURIComponent(`#${word}`)}`);
    await expect(friend.locator('article', { hasText: word })).toBeVisible();

    // Sumaiya is a stranger to Rafi: not found, and no sign that the post exists.
    const stranger = await open('sumaiya');
    await stranger.goto(`/search?q=${word}&tab=posts`);
    await expect(stranger.getByText(/Nothing found for/)).toBeVisible();
    await expect(stranger.locator('article', { hasText: word })).toHaveCount(0);
    await stranger.goto(`/search?q=${encodeURIComponent(`#${word}`)}`);
    await expect(stranger.locator('article', { hasText: word })).toHaveCount(0);
    await expect(stranger.getByText(`Friends only: a spare ticket`)).toHaveCount(0);
    // The post is not in the other tabs either.
    await stranger.goto(`/search?q=${word}`);
    await expect(stranger.getByText(/Nothing found for/)).toBeVisible();
  });

  test('the seeded friends-only ride post is found by Imran\'s friend Rafi and not by Sumaiya', async ({ open }) => {
    const rafi = await open('rafi');
    await rafi.goto('/search?q=ride%20to%20Faro&tab=posts');
    await expect(rafi.locator('article', { hasText: 'share a ride to Faro' })).toBeVisible();

    const sumaiya = await open('sumaiya');
    await sumaiya.goto('/search?q=ride%20to%20Faro&tab=posts');
    await expect(sumaiya.getByText(/Nothing found for/)).toBeVisible();
    await expect(sumaiya.locator('article')).toHaveCount(0);
  });

  test('words typed in the box are plain text: no markup is drawn and no script runs', async ({ open }) => {
    const page = await open('rafi');
    let dialogs = 0;
    page.on('dialog', async (dialog) => {
      dialogs += 1;
      await dialog.dismiss();
    });
    const evil = '<img src=x onerror=alert(1)>';
    await page.goto('/search');
    await box(page).fill(evil);
    await expect(page.getByText(/Nothing found for/)).toBeVisible();
    await expect(page.getByText(evil, { exact: false }).first()).toBeVisible();
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    // The same words from the address bar.
    await page.goto(`/search?q=${encodeURIComponent(evil)}&tab=people`);
    await expect(page.getByText(/Nothing found for/)).toBeVisible();
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(dialogs).toBe(0);
  });

  test('a search can be repeated by anyone logged in but nothing is returned without a login', async ({ browser }) => {
    const anonymous = await browser.newContext({ baseURL: `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}` });
    for (const path of ['/v1/search/top?q=room', '/v1/search/posts?q=room', '/v1/search/people?q=ra', '/v1/tags/suggest?q=ro', '/v1/tags/trending', '/v1/tags/lookup?name=room']) {
      const res = await anonymous.request.get(path, { headers: { Origin: `http://localhost:${process.env.E2E_WEB_PORT ?? '5273'}` } });
      expect(res.status(), path).toBe(401);
    }
    await anonymous.close();
  });
});
