import type { BrowserContext, Locator, Page } from '@playwright/test';
import { apiAs, expect, expectNoSidewaysScroll, MEDIUM_PHONE, SMALL_PHONE, test, type Screen } from './fixtures';

/**
 * Change 4, in a real Chrome: tight comment rows with big invisible tap areas, grey loading shapes, and @mentions.
 * Each test writes its own post, so the tests do not depend on each other.
 */
interface Made {
  postId: string;
}

async function makePost(context: BrowserContext, text: string, audience: 'public' | 'friends' = 'public'): Promise<Made> {
  const post = await apiAs(context)<{ id: string }>('POST', '/v1/posts', { kind: 'post', audience, text });
  return { postId: post.id };
}

const comment = (context: BrowserContext, postId: string, text: string, parentId?: string, mentions?: Array<{ userId: string; start: number; length: number }>) =>
  apiAs(context)<{ id: string }>('POST', `/v1/posts/${postId}/replies`, { text, ...(parentId ? { parentId } : {}), ...(mentions ? { mentions } : {}) });

const me = (context: BrowserContext) => apiAs(context)<{ id: string; name: string }>('GET', '/v1/me');

/**
 * Waits until the sheet has stopped sliding up. A measurement or a hit test taken while it still moves is off by a pixel or more
 * (the sheet travels about 100px in a third of a second). Animations that never end, like the grey pulse, are not waited for.
 */
async function animationsDone(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
  );
}

/** Opens the comments of a post the way a person does: the Comment button under the post. */
async function openComments(page: Page, postText: string): Promise<Locator> {
  await page.goto('/');
  const article = page.locator('article', { hasText: postText }).first();
  await article.getByRole('button', { name: 'Comment', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await animationsDone(page);
  return sheet;
}

/** The size of each top-level comment, and the gaps between them. */
const commentSizes = (sheet: Locator) =>
  sheet.evaluate((el) => {
    const items = [...el.querySelectorAll('ul > li')].filter((li) => li.parentElement?.closest('li') === null) as HTMLElement[];
    const rects = items.map((li) => li.getBoundingClientRect());
    return { heights: rects.map((r) => Math.round(r.height)), gaps: rects.slice(1).map((r, i) => Math.round(r.top - rects[i]!.bottom)) };
  });

/**
 * The small words under the comments (Helpful, Reply, Report, "View N replies") and the invisible tap area around each of them.
 * The area is drawn by the button itself (its ::after), so its size is read from the style the browser really uses.
 */
const tapAreas = (scope: Locator) =>
  scope.evaluate((root) => {
    const found = [...root.querySelectorAll<HTMLElement>('li button, li a')].filter((el) => getComputedStyle(el, '::after').position === 'absolute');
    return found.map((el) => {
      const r = el.getBoundingClientRect();
      const area = getComputedStyle(el, '::after');
      return {
        label: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim(),
        // "View 3 replies" and "Hide replies" are rows; the other small words are Helpful, Reply, Report and Mark as solution.
        row: el.hasAttribute('aria-expanded'),
        width: Math.round(parseFloat(area.width)),
        height: Math.round(parseFloat(area.height)),
        wordHeight: Math.round(r.height),
        // How far the area reaches above, below and to each side of the word (a negative offset means it reaches outside).
        up: 0 - parseFloat(area.top),
        down: 0 - parseFloat(area.bottom),
        side: 0 - parseFloat(area.left),
      };
    });
  });

/** Is the element at this point (measured from the middle of `target`) the target itself, or something inside it? */
const hitsTarget = (target: Locator, dx: number, dy: number) =>
  target.evaluate(
    (el, [ox, oy]) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2 + ox!, r.top + r.height / 2 + oy!);
      return !!hit && el.contains(hit);
    },
    [dx, dy],
  );

/**
 * Do any two tap areas overlap, or does a tap area cover another button or link? A finger must always reach the word that is nearest.
 * (A name inside the text of a comment is left out: it is lifted above the areas on purpose, see MentionText.)
 */
const tapConflicts = (scope: Locator) =>
  scope.evaluate((root) => {
    type Box = { top: number; bottom: number; left: number; right: number };
    const items = [...root.querySelectorAll<HTMLElement>('a, button')].filter((el) => !(el.tagName === 'A' && el.closest('p')));
    const boxOf = (el: HTMLElement): Box => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    const areaOf = (el: HTMLElement): Box | null => {
      const style = getComputedStyle(el, '::after');
      if (style.position !== 'absolute') return null;
      const r = el.getBoundingClientRect();
      return { top: r.top + parseFloat(style.top), bottom: r.bottom - parseFloat(style.bottom), left: r.left + parseFloat(style.left), right: r.right - parseFloat(style.right) };
    };
    const touch = (a: Box, b: Box) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const label = (el: HTMLElement) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 28);
    const problems: string[] = [];
    for (const a of items) {
      const area = areaOf(a);
      if (!area) continue;
      for (const b of items) {
        if (a === b) continue;
        if (touch(area, boxOf(b))) problems.push(`area of "${label(a)}" covers "${label(b)}"`);
        const other = areaOf(b);
        if (other && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING && touch(area, other)) problems.push(`areas of "${label(a)}" and "${label(b)}" overlap`);
      }
    }
    return problems;
  });

/** A sheet of comments to look at: Tanvir writes a comment, Rafi answers it, Nusrat writes another. */
async function thread(prefix: string, windowOf: (who: 'rafi' | 'tanvir' | 'nusrat') => Promise<BrowserContext>) {
  const rafi = await windowOf('rafi');
  const tanvir = await windowOf('tanvir');
  const nusrat = await windowOf('nusrat');
  const { postId } = await makePost(rafi, prefix);
  const first = await comment(tanvir, postId, 'Great video, thank you for sharing');
  await comment(nusrat, postId, 'I agree with this one');
  await comment(rafi, postId, 'Welcome, my friend', first.id);
  return { postId, rafi, tanvir, nusrat };
}

test.describe('comments (change 4)', () => {
  test.describe.configure({ mode: 'serial' });

  test('a comment is 66px tall, with "View N replies" under it 92px, and 4px between comments', async ({ open, windowOf }) => {
    await thread('E2E comment sizes', windowOf);
    const page = await open('rafi');
    const sheet = await openComments(page, 'E2E comment sizes');
    await expect(sheet.getByText('I agree with this one')).toBeVisible();
    const { heights, gaps } = await commentSizes(sheet);
    // The first comment has a reply ("View 1 reply" row), the second has none.
    expect(heights).toEqual([92, 66]);
    expect(gaps).toEqual([4]);
    const view = sheet.getByRole('button', { name: 'View 1 reply' });
    expect(Math.round((await view.boundingBox())!.height)).toBe(24);
    // The small words are 12px tall: the tap area (next test) is what makes them easy to hit.
    expect(Math.round((await sheet.getByRole('button', { name: 'Helpful' }).first().boundingBox())!.height)).toBe(12);
    await expectNoSidewaysScroll(page);
  });

  test('every small word has an invisible 44px tap area, and a tap anywhere in it reaches that word', async ({ open, windowOf }) => {
    await thread('E2E tap areas', windowOf);
    const page = await open('rafi');
    const sheet = await openComments(page, 'E2E tap areas');
    await expect(sheet.getByText('Great video, thank you for sharing')).toBeVisible();

    const areas = await tapAreas(sheet);
    expect(areas.map((a) => a.label)).toEqual(expect.arrayContaining(['Helpful', 'Reply to Tanvir Hasan', 'Report', 'View 1 reply']));
    for (const a of areas) {
      // The words get 44px. The "View 3 replies" row gets 36px: the most that fits without covering the name of the next comment.
      expect(a.height, `${a.label}: height`).toBe(a.row ? 36 : 44);
      expect(a.width, `${a.label}: width`).toBeGreaterThanOrEqual(44);
      // The words reach 30px up and 2px down; the rows reach 0px up and 12px down. Both reach 8px to each side.
      expect({ up: a.up, down: a.down, side: a.side }, `${a.label}: edges`).toEqual(a.row ? { up: 0, down: 12, side: 8 } : { up: 30, down: 2, side: 8 });
    }

    // No tap area overlaps another one or covers another button, with the replies folded and unfolded.
    expect(await tapConflicts(sheet)).toEqual([]);

    const helpful = sheet.getByRole('button', { name: 'Helpful' }).first();
    const reply = sheet.getByRole('button', { name: 'Reply to Tanvir Hasan' });
    for (const target of [helpful, reply]) {
      const w = (await target.boundingBox())!.width;
      // The area reaches 30px above the word and 8px to each side. Measured from the middle of the 12px word, and always 2px inside the
      // edge: a browser snaps every edge to a whole screen pixel, so a point 1px from an edge can go either way. (The 2px below the word
      // are checked in the style above; they are too thin to hit-test, and the next row starts right under them.)
      for (const [dx, dy] of [
        [0, -34],
        [-(w / 2 + 6), 0],
        [w / 2 + 6, 0],
      ] as const) {
        expect(await hitsTarget(target, dx, dy), `inside at ${dx},${dy}`).toBe(true);
      }
      // Just outside the area, the word is not hit.
      for (const [dx, dy] of [
        [0, -39],
        [0, 11],
        [-(w / 2 + 11), 0],
      ] as const) {
        expect(await hitsTarget(target, dx, dy), `outside at ${dx},${dy}`).toBe(false);
      }
    }

    // A real tap on the area above the word presses the word.
    await helpful.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await helpful.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y - 20);
    await expect(helpful).toHaveAttribute('aria-pressed', 'true');

    // The "View 1 reply" row: the area starts at the top of the row and reaches 12px below it.
    const view = sheet.getByRole('button', { name: 'View 1 reply' });
    expect(await hitsTarget(view, 0, 22)).toBe(true);
    expect(await hitsTarget(view, 0, -10)).toBe(true);
    expect(await hitsTarget(view, 0, 28)).toBe(false);
    expect(await hitsTarget(view, 0, -16)).toBe(false);
    const viewBox = (await view.boundingBox())!;
    await page.mouse.click(viewBox.x + viewBox.width / 2, viewBox.y + viewBox.height + 8);
    await expect(sheet.getByText('Welcome, my friend')).toBeVisible();
    // Unfolded: "Hide replies" has the same kind of area, and still nothing overlaps.
    await expect(sheet.getByRole('button', { name: 'Hide replies' })).toBeVisible();
    expect(await tapConflicts(sheet)).toEqual([]);
  });

  test('a name in a comment can still be tapped where the tap area of "Helpful" reaches up into the bubble', async ({ open, windowOf }) => {
    const { postId, tanvir } = await thread('E2E link wins', windowOf);
    const jannat = await me(await windowOf('jannat'));
    await comment(tanvir, postId, '@Jannat Ara thanks', undefined, [{ userId: jannat.id, start: 0, length: 11 }]);
    const page = await open('rafi');
    const sheet = await openComments(page, 'E2E link wins');
    const link = sheet.getByRole('link', { name: '@Jannat Ara' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', `/u/${jannat.id}`);
    // The lowest part of the line of text is also inside the tap area of "Helpful" under it. The name must win there.
    const box = (await link.boundingBox())!;
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('a')?.getAttribute('href') ?? null, [box.x + 10, box.y + box.height - 2]);
    expect(hit).toBe(`/u/${jannat.id}`);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/u/${jannat.id}$`));
  });

  test('while the comments load, grey shapes as tall as real comments are shown, and they pulse', async ({ open, windowOf }) => {
    await thread('E2E skeleton', windowOf);
    const page = await open('rafi');
    await page.route('**/v1/posts/*/replies', async (route) => {
      if (route.request().method() === 'GET') await new Promise((resolve) => setTimeout(resolve, 2000));
      await route.continue();
    });
    const sheet = await openComments(page, 'E2E skeleton');
    const loading = sheet.getByRole('status');
    await expect(loading).toBeVisible();
    await expect(loading).toHaveAttribute('aria-busy', 'true');
    await expect(loading).toContainText('Loading');
    // Six rows: 66px for a one-line comment and 86px for a two-line one, the same heights the real comments will have.
    const heights = await loading.evaluate((el) => [...el.children].filter((c) => c.getAttribute('aria-hidden') === 'true').map((c) => Math.round(c.getBoundingClientRect().height)));
    expect(heights).toEqual([66, 86, 66, 86, 66, 66]);
    expect(await loading.evaluate((el) => getComputedStyle(el.querySelector('.animate-pulse')!).animationName)).toBe('pulse');
    // When the real comments arrive the shapes are gone.
    await expect(sheet.getByText('Great video, thank you for sharing')).toBeVisible();
    await expect(sheet.getByRole('status')).toHaveCount(0);
  });

  test('the grey shapes stay still when the phone asks for less movement', async ({ open, windowOf }) => {
    await thread('E2E calm skeleton', windowOf);
    const page = await open('rafi');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/v1/posts/*/replies', async (route) => {
      if (route.request().method() === 'GET') await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    const sheet = await openComments(page, 'E2E calm skeleton');
    const loading = sheet.getByRole('status');
    await expect(loading).toBeVisible();
    expect(await loading.evaluate((el) => getComputedStyle(el.querySelector('.animate-pulse')!).animationName)).toBe('none');
  });

  test('typing @ lists friends; a tap writes the name; the comment shows a link; the friend gets one alert', async ({ open, windowOf }) => {
    const rafiWindow = await windowOf('rafi');
    const tanvirWindow = await windowOf('tanvir');
    const tanvirId = (await me(tanvirWindow)).id;
    const { postId } = await makePost(rafiWindow, 'E2E mention flow');
    const page = await open('rafi');
    const sheet = await openComments(page, 'E2E mention flow');
    const box = sheet.getByRole('combobox', { name: 'Write a comment' });
    await box.click();
    await page.keyboard.type('@');
    const list = sheet.getByRole('listbox', { name: 'People you can mention' });
    await expect(list).toBeVisible();
    const names = await list.getByRole('option').locator('span.truncate.font-semibold').allTextContents();
    expect(names).toEqual(expect.arrayContaining(['Tanvir Hasan', 'Jannat Ara', 'Nusrat Jahan']));
    // Each row is at least 44px tall, and the list stays above the box.
    for (const row of await list.getByRole('option').all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const listBox = (await list.boundingBox())!;
    const boxBox = (await box.boundingBox())!;
    expect(listBox.y + listBox.height).toBeLessThanOrEqual(boxBox.y);

    await page.keyboard.type('Tan');
    await expect(list.getByRole('option')).toHaveCount(1);
    await list.getByRole('option', { name: /Tanvir Hasan/ }).click();
    await expect(box).toHaveValue('@Tanvir Hasan ');
    await expect(box).toBeFocused();
    await expect(list).toBeHidden();
    await page.keyboard.type('great tip');
    await box.press('Enter');

    const link = sheet.getByRole('link', { name: '@Tanvir Hasan' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', `/u/${tanvirId}`);
    await expect(sheet.getByText('great tip')).toBeVisible();

    // The friend got exactly one alert, and it opens the post.
    const news = await apiAs(tanvirWindow)<{ items: Array<{ type: string; target: { id: string } | null; actor: { name: string } | null; data: { snippet?: string } }> }>('GET', '/v1/notifications');
    const mentions = news.items.filter((n) => n.type === 'mention' && n.target?.id === postId);
    expect(mentions).toHaveLength(1);
    expect(mentions[0]!.actor?.name).toBe('Rafi Ahmed');
    const tanvirPage = await open('tanvir');
    await tanvirPage.goto('/notifications');
    await expect(tanvirPage.getByText(/mentioned you in a comment/).first()).toBeVisible();
  });

  test('with the keyboard: arrows move, Enter picks, Escape closes the list and keeps the comments open', async ({ open, windowOf }) => {
    const rafiWindow = await windowOf('rafi');
    await makePost(rafiWindow, 'E2E mention keyboard');
    const page = await open('rafi');
    const sheet = await openComments(page, 'E2E mention keyboard');
    const box = sheet.getByRole('combobox', { name: 'Write a comment' });
    await box.click();
    await page.keyboard.type('@');
    const list = sheet.getByRole('listbox');
    await expect(list).toBeVisible();
    const options = list.getByRole('option');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    const second = (await options.nth(1).textContent()) ?? '';
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(box).toHaveAttribute('aria-activedescendant', (await options.nth(1).getAttribute('id'))!);

    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(sheet).toBeVisible(); // the comments stay open: Escape closed only the list
    await page.keyboard.type('x');
    await expect(list).toBeHidden(); // "x" is no friend (nobody has this start), so nothing opens
    await page.keyboard.press('Backspace');
    await expect(list).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const picked = await box.inputValue();
    expect(picked.startsWith('@')).toBe(true);
    expect(picked.endsWith(' ')).toBe(true);
    expect(second).toContain(picked.trim().slice(1)); // the row also holds the round picture (the two letters of the name)
  });

  test('a friends-only post: someone who cannot see it is never offered, and the box says why', async ({ open, windowOf }) => {
    const rafiWindow = await windowOf('rafi');
    await makePost(rafiWindow, 'E2E friends only mention', 'friends');
    const page = await open('rafi');
    const sheet = await openComments(page, 'E2E friends only mention');
    const box = sheet.getByRole('combobox', { name: 'Write a comment' });
    await box.click();
    // Sumaiya is no friend of Rafi, so she cannot see this post.
    await page.keyboard.type('@Sumaiya');
    await expect(sheet.getByText('No one found. You can only mention people who can see this post.')).toBeVisible();
    await expect(sheet.getByRole('listbox')).toHaveCount(0);
  });

  test('a person who changes a name after picking it sends plain text: no alert', async ({ open, windowOf }) => {
    const rafiWindow = await windowOf('rafi');
    const farhanaWindow = await windowOf('farhana');
    const { postId } = await makePost(rafiWindow, 'E2E edited name');
    const page = await open('rafi');
    const sheet = await openComments(page, 'E2E edited name');
    const box = sheet.getByRole('combobox', { name: 'Write a comment' });
    await box.click();
    await page.keyboard.type('@Farh');
    await sheet.getByRole('option', { name: /Farhana Akter/ }).click();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Backspace'); // "Farhana Akte"
    // Touching the name opens the list again (she is still a match). Closing it, Enter sends the text as it is.
    await expect(sheet.getByRole('option', { name: /Farhana Akter/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await box.press('Enter');
    await expect(sheet.getByText('@Farhana Akte')).toBeVisible();
    await expect(sheet.getByRole('link', { name: /^@Farhana/ })).toHaveCount(0);
    const news = await apiAs(farhanaWindow)<{ items: Array<{ type: string; target: { id: string } | null }> }>('GET', '/v1/notifications');
    expect(news.items.filter((n) => n.type === 'mention' && n.target?.id === postId)).toHaveLength(0);
  });

  for (const [lang, screen, listName] of [
    ['bn', SMALL_PHONE, 'যাঁদের নাম লিখতে পারেন'],
    ['pt', MEDIUM_PHONE, 'Pessoas que pode mencionar'],
  ] as Array<[ 'bn' | 'pt', Screen, string ]>) {
    test(`in ${lang} on a ${screen.width}px screen: tap areas stay 44px, long words wrap, and the list fits the screen`, async ({ open, windowOf }) => {
      const { postId, nusrat } = await thread(`E2E ${lang} comments`, windowOf);
      await comment(nusrat, postId, 'Veryveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryverylongword');
      const page = await open('rafi', { lang, screen });
      await page.goto(`/post/${postId}`);
      const reply = page.getByRole('combobox');
      await expect(reply).toBeVisible();
      await expect(page.getByText('Great video, thank you for sharing')).toBeVisible();

      const areas = await tapAreas(page.locator('body'));
      expect(areas.length).toBeGreaterThanOrEqual(6);
      for (const a of areas) {
        expect(a.height, `${a.label}: height`).toBe(a.row ? 36 : 44);
        expect(a.width, `${a.label}: width`).toBeGreaterThanOrEqual(44);
      }
      expect(await tapConflicts(page.locator('body'))).toEqual([]);
      await expectNoSidewaysScroll(page);

      await reply.click();
      await page.keyboard.type('@');
      const list = page.getByRole('listbox');
      await expect(list).toBeVisible();
      await expect(list).toHaveAttribute('aria-label', listName);
      const lb = (await list.boundingBox())!;
      expect(lb.x).toBeGreaterThanOrEqual(0);
      expect(lb.x + lb.width).toBeLessThanOrEqual(screen.width);
      expect(lb.y).toBeGreaterThanOrEqual(0);
      await expectNoSidewaysScroll(page);
    });
  }

  test('Settings: "Alerts when someone mentions me" is saved, and "No one" stops the alert but not the link', async ({ open, windowOf }) => {
    const rafiWindow = await windowOf('rafi');
    const tanvirWindow = await windowOf('tanvir');
    const tanvir = await me(tanvirWindow);
    const choose = async (name: string) => {
      const page = await open('tanvir');
      await page.goto('/settings');
      const group = page.getByRole('group', { name: 'Alerts when someone mentions me' });
      await group.getByRole('button', { name }).click();
      await expect(group.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      await page.reload();
      await expect(page.getByRole('group', { name: 'Alerts when someone mentions me' }).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      await page.close();
    };
    try {
      await choose('No one');
      const { postId } = await makePost(rafiWindow, 'E2E alerts off');
      const written = await comment(rafiWindow, postId, '@Tanvir Hasan hello', undefined, [{ userId: tanvir.id, start: 0, length: 13 }]);
      expect(written.id).toBeTruthy();
      const news = await apiAs(tanvirWindow)<{ items: Array<{ type: string; target: { id: string } | null }> }>('GET', '/v1/notifications');
      expect(news.items.filter((n) => n.type === 'mention' && n.target?.id === postId)).toHaveLength(0);
      // The name is still a link in the comment.
      const page = await open('rafi');
      const sheet = await openComments(page, 'E2E alerts off');
      await expect(sheet.getByRole('link', { name: '@Tanvir Hasan' })).toHaveAttribute('href', `/u/${tanvir.id}`);
    } finally {
      await choose('Everyone');
    }
  });
});
