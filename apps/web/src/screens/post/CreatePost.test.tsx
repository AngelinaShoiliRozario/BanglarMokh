import type { Post } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { groupsApi, postsApi, tagsApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import * as upload from '@/lib/upload';
import { loginAsMe, renderApp } from '@/test-utils';
import { CreatePost } from './CreatePost';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    postsApi: { ...actual.postsApi, create: vi.fn() },
    groupsApi: { ...actual.groupsApi, list: vi.fn() },
    tagsApi: { ...actual.tagsApi, suggest: vi.fn() },
  };
});
vi.mock('@/lib/upload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/upload')>();
  return { ...actual, uploadFile: vi.fn(), readImageSize: vi.fn(), readVideoDuration: vi.fn(), shrinkImage: vi.fn() };
});

const jpg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const mp4 = (name = 'clip.mp4') => new File(['x'], name, { type: 'video/mp4' });
const hex = (n: number) => `/uploads/${n.toString(16).padStart(32, '0')}.webp`;
const starters = ['nif', 'aima', 'room', 'job', 'health', 'papers', 'language'].map((n) => ({ name: n, label: n, posts: 0 }));

let blobs = 0;

beforeEach(() => {
  blobs = 0;
  URL.createObjectURL = vi.fn(() => `blob:http://localhost/${++blobs}`);
  URL.revokeObjectURL = vi.fn();
  vi.mocked(groupsApi.list).mockReset().mockResolvedValue({ items: [] });
  vi.mocked(postsApi.create).mockReset();
  vi.mocked(tagsApi.suggest)
    .mockReset()
    .mockImplementation(async (q) => ({ items: starters.filter((s) => s.name.startsWith(q.toLowerCase())) }));
  let uploads = 0;
  vi.mocked(upload.uploadFile).mockReset().mockImplementation(async () => hex(++uploads));
  vi.mocked(upload.shrinkImage).mockReset().mockImplementation(async (file) => file);
  vi.mocked(upload.readImageSize).mockReset().mockResolvedValue({ width: 1600, height: 1000 });
  vi.mocked(upload.readVideoDuration).mockReset().mockResolvedValue(12);
  loginAsMe();
});

async function open(route = '/post/new') {
  const user = userEvent.setup({ applyAccept: false });
  const view = await renderApp(<CreatePost />, route);
  const photoInput = view.container.querySelector<HTMLInputElement>('input[type="file"][accept*="image"]')!;
  const videoInput = view.container.querySelector<HTMLInputElement>('input[type="file"][accept*="video"]')!;
  const text = screen.getByRole('textbox', { name: 'Post text' });
  return { user, photoInput, videoInput, text, ...view };
}

/** The "Post" button of the top bar. (The "Post" tab of the Post / Ask for help switch has the same name, but it is a toggle.) */
const submit = () => screen.getAllByRole('button', { name: 'Post' }).find((b) => !b.hasAttribute('aria-pressed'))!;

/** The buttons that cover the pictures of the grid (one per picture; the fifth says "See all" when there are more than five). */
const tiles = () => screen.queryAllByRole('button', { name: /^Photo \d+ of \d+( was not sent)?: choose what to do$/ });

/** Opens the small menu of one photo (1 = first). */
async function menuOf(user: ReturnType<typeof userEvent.setup>, number: number, total: number) {
  await user.click(screen.getByRole('button', { name: `Photo ${number} of ${total}: choose what to do` }));
  return screen.findByRole('dialog', { name: 'This photo' });
}

function savedPost(over: Partial<Post> = {}): Post {
  return {
    id: 'post-0000042',
    kind: 'post',
    text: 'x',
    topic: null,
    tags: [],
    audience: 'public',
    group: null,
    city: 'Lisbon',
    author: { id: 'me-0000001', name: 'Rafi Ahmed', avatarUrl: null, city: 'Lisbon' },
    media: [],
    likeCount: 0,
    replyCount: 0,
    shareCount: 0,
    viewCount: 0,
    solved: false,
    solution: null,
    viewer: { liked: false, saved: false, following: false },
    createdAt: new Date().toISOString(),
    ...over,
  };
}

describe('Create post: photos', () => {
  it('the photo picker accepts many files at once, and only the image types we allow', async () => {
    const { photoInput, videoInput } = await open();
    expect(photoInput).toHaveAttribute('multiple');
    expect(photoInput.accept).toBe('image/jpeg,image/png,image/webp');
    expect(videoInput).not.toHaveAttribute('multiple');
  });

  it('shows the photos in the same grid as the feed, with a count; tapping one opens its menu', async () => {
    const { user, photoInput } = await open();
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg'), jpg('c.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(3));
    expect(screen.getByText('3 of 10 photos')).toBeInTheDocument();
    expect(screen.getByText('This is how your photos will look in the feed. The first photo is the big one.')).toBeInTheDocument();
    expect(screen.getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual(
      expect.arrayContaining(['Photo 1 of 3 by Rafi Ahmed', 'Photo 2 of 3 by Rafi Ahmed', 'Photo 3 of 3 by Rafi Ahmed']),
    );

    const menu = await menuOf(user, 2, 3);
    expect(within(menu).getByText('Photo 2')).toBeInTheDocument();
    await user.click(within(menu).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(tiles()).toHaveLength(2));
    expect(screen.getByText('2 of 10 photos')).toBeInTheDocument();
    // The temporary address of the removed photo is given back to the browser.
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('"Make first" puts a photo at the front (the first photo is the big one)', async () => {
    const { user, text, photoInput } = await open();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    await user.type(text, 'Order');
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg'), jpg('c.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(3));
    const menu = await menuOf(user, 3, 3);
    await user.click(within(menu).getByRole('button', { name: 'Make first' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // The first photo has nothing to move up.
    const first = await menuOf(user, 1, 3);
    expect(within(first).queryByRole('button', { name: 'Make first' })).not.toBeInTheDocument();
    await user.click(within(first).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(tiles()).toHaveLength(2));
  });

  it('the order shown is the order sent', async () => {
    const { user, text, photoInput } = await open();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    await user.type(text, 'Order');
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg'), jpg('c.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(3));
    const menu = await menuOf(user, 3, 3);
    await user.click(within(menu).getByRole('button', { name: 'Make first' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(submit());
    await waitFor(() => expect(postsApi.create).toHaveBeenCalledTimes(1));
    // The photos were sent in the order they were picked: a = 1, b = 2, c = 3. Now c is first.
    expect(vi.mocked(postsApi.create).mock.calls[0]?.[0].media).toEqual([
      { type: 'image', url: hex(3) },
      { type: 'image', url: hex(1) },
      { type: 'image', url: hex(2) },
    ]);
  });

  it('photos can be added in more than one go with "Add more photos"', async () => {
    const { user, photoInput } = await open();
    await user.upload(photoInput, [jpg('a.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Add more photos' })).toBeInTheDocument();
    await user.upload(photoInput, [jpg('b.jpg'), jpg('c.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(3));
  });

  it('never keeps more than ten photos, says how many were left out, and hides "Add more"', async () => {
    const { user, photoInput } = await open();
    await user.upload(photoInput, Array.from({ length: 12 }, (_, i) => jpg(`p${i}.jpg`)));
    await screen.findByText('10 of 10 photos');
    expect(screen.getByText('You can add up to 10 photos. 2 photos were not added.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add more photos' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Photo' })).toBeDisabled();
  });

  it('with more than five photos the fifth square says "See all", and it lists every photo', async () => {
    const { user, photoInput } = await open();
    await user.upload(photoInput, Array.from({ length: 7 }, (_, i) => jpg(`p${i}.jpg`)));
    await screen.findByText('7 of 10 photos');
    expect(tiles()).toHaveLength(4); // the fifth square is the "See all" button
    await user.click(screen.getByRole('button', { name: 'See all 7 photos' }));
    const list = await screen.findByRole('dialog', { name: 'Your photos' });
    expect(within(list).getAllByRole('button', { name: 'Remove' })).toHaveLength(7);
    await user.click(within(list).getAllByRole('button', { name: 'Remove' })[0]!);
    await screen.findByText('6 of 10 photos');
    // The list stays open, so several photos can be removed one after the other.
    expect(screen.getByRole('dialog', { name: 'Your photos' })).toBeInTheDocument();
  });

  it('skips a file that is not a photo we allow, tells why, and keeps the good ones', async () => {
    const { user, photoInput } = await open();
    await user.upload(photoInput, [jpg('good.jpg'), new File(['x'], 'evil.svg', { type: 'image/svg+xml' }), new File(['x'], 'doc.pdf', { type: 'application/pdf' })]);
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(screen.getByRole('alert')).toHaveTextContent('This file type is not allowed');
  });

  it('a photo that is too big is skipped with its own message', async () => {
    const { user, photoInput } = await open();
    const big = new File(['x'], 'big.jpg', { type: 'image/jpeg' });
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
    await user.upload(photoInput, [big]);
    expect(await screen.findByRole('alert')).toHaveTextContent(/too big|too large|10 ?MB/i);
    expect(tiles()).toHaveLength(0);
  });

  it('the same file chosen twice is added once', async () => {
    const { user, photoInput } = await open();
    const file = jpg('same.jpg');
    await user.upload(photoInput, [file, file]);
    await waitFor(() => expect(tiles()).toHaveLength(1));
    await user.upload(photoInput, [file]);
    expect(tiles()).toHaveLength(1);
  });

  it('warns about documents as soon as there is a photo', async () => {
    const { user, photoInput } = await open();
    expect(screen.queryByText(/Do not show passport/)).not.toBeInTheDocument();
    await user.upload(photoInput, [jpg('a.jpg')]);
    expect(await screen.findByText('Do not show passport, residence card, tax or bank papers in a photo. Everyone can see public photos.')).toBeInTheDocument();
  });

  it('leaving the screen gives every temporary picture address back', async () => {
    const { user, photoInput, unmount } = await open();
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(2));
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
});

describe('Create post: photos are sent as soon as they are picked', () => {
  it('starts sending right away (smaller first), before the Post button is pressed', async () => {
    const { user, photoInput } = await open();
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg')]);
    await waitFor(() => expect(upload.uploadFile).toHaveBeenCalledTimes(2));
    expect(upload.shrinkImage).toHaveBeenCalledTimes(2);
    expect(vi.mocked(upload.uploadFile).mock.calls.map((c) => [c[0], c[2]])).toEqual([
      ['image', 'a.jpg'],
      ['image', 'b.jpg'],
    ]);
    expect(postsApi.create).not.toHaveBeenCalled();
  });

  it('a photo that was removed before it was sent is not sent', async () => {
    const { user, photoInput } = await open();
    vi.mocked(upload.shrinkImage).mockReset().mockImplementation(() => new Promise<File>(() => {})); // never finishes
    await user.upload(photoInput, [jpg('a.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(1));
    const menu = await menuOf(user, 1, 1);
    await user.click(within(menu).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(tiles()).toHaveLength(0));
    expect(upload.uploadFile).not.toHaveBeenCalled();
  });

  it('a photo the server refuses shows "Not sent"; "Try again" sends it, and Post waits for it', async () => {
    const { user, text, photoInput } = await open();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    vi.mocked(upload.uploadFile)
      .mockReset()
      .mockRejectedValueOnce(new ApiError(400, 'bad_image', 'x'))
      .mockImplementation(async () => hex(9));
    await user.type(text, 'One photo');
    await user.upload(photoInput, [jpg('a.jpg')]);
    const tile = await screen.findByRole('button', { name: 'Photo 1 of 1 was not sent: choose what to do' });
    expect(within(tile.parentElement!).getByText('Not sent')).toBeInTheDocument();

    // Pressing Post with a photo that failed tells why, and posts nothing.
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('Some photos were not sent. Tap the photo with “!” to try again, or remove it.');
    expect(postsApi.create).not.toHaveBeenCalled();

    await user.click(tile);
    const menu = await screen.findByRole('dialog', { name: 'This photo' });
    expect(within(menu).getByText('This picture could not be read. Try another one.')).toBeInTheDocument();
    await user.click(within(menu).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Photo 1 of 1: choose what to do' })).toBeInTheDocument());
    await user.click(submit());
    await waitFor(() => expect(postsApi.create).toHaveBeenCalledTimes(1));
    expect(vi.mocked(postsApi.create).mock.calls[0]?.[0].media).toEqual([{ type: 'image', url: hex(9) }]);
  });

  it('when the server says "too many", it waits by itself, tells so, and goes on', async () => {
    const { user, photoInput } = await open();
    vi.mocked(upload.uploadFile)
      .mockReset()
      .mockRejectedValueOnce(new ApiError(429, 'rate_limited', 'x', { retryAfterSec: 1 }))
      .mockImplementation(async () => hex(7));
    await user.upload(photoInput, [jpg('a.jpg')]);
    expect(await screen.findByText('Too many photos at once. Please wait a little. Sending goes on by itself.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Too many photos at once/)).not.toBeInTheDocument(), { timeout: 4000 });
    expect(upload.uploadFile).toHaveBeenCalledTimes(2);
  });

  it('says how many photos are ready while they are sent', async () => {
    const { user, photoInput } = await open();
    vi.mocked(upload.uploadFile)
      .mockReset()
      .mockResolvedValueOnce(hex(1))
      .mockImplementationOnce(() => new Promise<string>(() => {}));
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg')]);
    expect(await screen.findByText('Sending photos: 1 of 2 ready')).toBeInTheDocument();
  });
});

describe('Create post: a video replaces photos, photos replace a video', () => {
  it('a video chosen after photos removes the photos and says so', async () => {
    const { user, photoInput, videoInput } = await open();
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(2));
    await user.upload(videoInput, mp4());
    expect(await screen.findByLabelText('Selected video')).toBeInTheDocument();
    expect(tiles()).toHaveLength(0);
    expect(screen.getByText('The photos were removed. A post can have photos or one video.')).toBeInTheDocument();
  });

  it('photos chosen after a video remove the video and say so', async () => {
    const { user, photoInput, videoInput } = await open();
    await user.upload(videoInput, mp4());
    await screen.findByLabelText('Selected video');
    await user.upload(photoInput, [jpg('a.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(screen.queryByLabelText('Selected video')).not.toBeInTheDocument();
    expect(screen.getByText('The video was removed. A post can have photos or one video.')).toBeInTheDocument();
  });
});

describe('Create post: Preview', () => {
  it('is switched off while there is nothing to preview', async () => {
    const { user, text } = await open();
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled();
    await user.type(text, 'Hello');
    expect(screen.getByRole('button', { name: 'Preview' })).toBeEnabled();
  });

  it('shows the real post card with the words, the name and every chosen photo, and posts nothing', async () => {
    const { user, text, photoInput } = await open();
    await user.type(text, 'Our trip to Sintra');
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg'), jpg('c.jpg'), jpg('d.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(4));
    await user.click(screen.getByRole('button', { name: 'Preview' }));

    const dialog = await screen.findByRole('dialog', { name: 'Post preview' });
    expect(within(dialog).getByText('This is how your post will look in the feed. Nothing is posted yet.')).toBeInTheDocument();
    const card = within(dialog).getByRole('article');
    expect(within(card).getByText('Rafi Ahmed')).toBeInTheDocument();
    expect(within(card).getByText('Our trip to Sintra')).toBeInTheDocument();
    expect(within(card).getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual([
      'Photo 1 of 4 by Rafi Ahmed',
      'Photo 2 of 4 by Rafi Ahmed',
      'Photo 3 of 4 by Rafi Ahmed',
      'Photo 4 of 4 by Rafi Ahmed',
    ]);
    // Nothing can be tapped inside the preview, and nothing was posted.
    expect(card.closest('[inert]')).not.toBeNull();
    expect(postsApi.create).not.toHaveBeenCalled();
  });

  it('shows the tags too: the ones from the box and the ones written in the words', async () => {
    const { user, text } = await open();
    await user.type(text, 'I need a #room in Lisbon');
    await user.click(screen.getByRole('button', { name: '#nif' }));
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    const dialog = await screen.findByRole('dialog', { name: 'Post preview' });
    const card = within(dialog).getByRole('article');
    expect(within(card).getByRole('link', { name: '#room' })).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: '#nif' })).toBeInTheDocument();
  });

  it('"Keep editing" closes it and keeps everything', async () => {
    const { user, text } = await open();
    await user.type(text, 'Keep me');
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    const dialog = await screen.findByRole('dialog', { name: 'Post preview' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(text).toHaveValue('Keep me');
  });

  it('"Post now" posts, just like the Post button', async () => {
    const { user, text } = await open();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    await user.type(text, 'From the preview');
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    const dialog = await screen.findByRole('dialog', { name: 'Post preview' });
    await user.click(within(dialog).getByRole('button', { name: 'Post now' }));
    await waitFor(() => expect(postsApi.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'post', text: 'From the preview', audience: 'public' })));
  });

  it('"Post now" is off when the post cannot be sent yet (a question needs a tag)', async () => {
    const { user, text } = await open();
    await user.click(screen.getByRole('button', { name: 'Ask for help' }));
    await user.type(text, 'Where is AIMA?');
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    const dialog = await screen.findByRole('dialog', { name: 'Post preview' });
    expect(within(dialog).getByRole('button', { name: 'Post now' })).toBeDisabled();
  });
});

describe('Create post: sending', () => {
  it('sends the photos that are still there, in the order shown', async () => {
    const { user, text, photoInput } = await open();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    await user.type(text, 'Three photos');
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg'), jpg('c.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(3));
    const menu = await menuOf(user, 1, 3);
    await user.click(within(menu).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(tiles()).toHaveLength(2));
    await user.click(submit());

    await waitFor(() => expect(postsApi.create).toHaveBeenCalledTimes(1));
    expect(postsApi.create).toHaveBeenCalledWith({
      kind: 'post',
      text: 'Three photos',
      audience: 'public',
      media: [
        { type: 'image', url: hex(2) },
        { type: 'image', url: hex(3) },
      ],
    });
  });

  it('Post waits for the photos that are still on their way, and nothing can be added meanwhile', async () => {
    const { user, text, photoInput } = await open();
    let release: (url: string) => void = () => {};
    vi.mocked(upload.uploadFile)
      .mockReset()
      .mockResolvedValueOnce(hex(1))
      .mockImplementationOnce(() => new Promise<string>((resolve) => (release = resolve)));
    await user.type(text, 'Slow');
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(2));
    await user.click(submit());
    expect(await screen.findByText('Sending photos: 1 of 2 ready')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add more photos' })).toBeDisabled();
    expect(postsApi.create).not.toHaveBeenCalled();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    release(hex(2));
    await waitFor(() => expect(postsApi.create).toHaveBeenCalled());
    expect(vi.mocked(postsApi.create).mock.calls[0]?.[0].media).toEqual([
      { type: 'image', url: hex(1) },
      { type: 'image', url: hex(2) },
    ]);
  });

  it('when posting fails after the upload, trying again does not upload the photos again', async () => {
    const { user, text, photoInput } = await open();
    vi.mocked(postsApi.create).mockRejectedValueOnce(new ApiError(500, 'internal', 'Something went wrong. Please try again.')).mockResolvedValueOnce(savedPost());
    await user.type(text, 'Retry');
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(2));
    await user.click(submit());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(submit());
    await waitFor(() => expect(postsApi.create).toHaveBeenCalledTimes(2));
    expect(upload.uploadFile).toHaveBeenCalledTimes(2);
    const [first, second] = vi.mocked(postsApi.create).mock.calls;
    expect(second?.[0].media).toEqual(first?.[0].media);
  });

  it('a video is sent alone, with its length', async () => {
    const { user, text, videoInput } = await open();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    await user.type(text, 'A clip');
    await user.upload(videoInput, mp4());
    await screen.findByLabelText('Selected video');
    await user.click(submit());
    await waitFor(() => expect(postsApi.create).toHaveBeenCalled());
    expect(vi.mocked(upload.uploadFile).mock.calls[0]?.[0]).toBe('video');
    expect(vi.mocked(postsApi.create).mock.calls[0]?.[0].media).toEqual([{ type: 'video', url: hex(1), durationSec: 12 }]);
  });

  it('photos alone are enough for a normal post (like Facebook): the Post button is on without words', async () => {
    const { user, photoInput } = await open();
    expect(submit()).toBeDisabled();
    await user.upload(photoInput, [jpg('a.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(submit()).toBeEnabled();

    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    await user.click(submit());
    await waitFor(() => expect(postsApi.create).toHaveBeenCalledTimes(1));
    expect(postsApi.create).toHaveBeenCalledWith({ kind: 'post', text: '', audience: 'public', media: [{ type: 'image', url: hex(1) }] });
  });

  it('a video alone is enough for a normal post too', async () => {
    const { user, videoInput } = await open();
    expect(submit()).toBeDisabled();
    await user.upload(videoInput, mp4());
    await waitFor(() => expect(submit()).toBeEnabled());
  });

  it('a post without photos sends no media at all', async () => {
    const { user, text } = await open();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    await user.type(text, 'Words only');
    await user.click(submit());
    await waitFor(() => expect(postsApi.create).toHaveBeenCalled());
    expect(vi.mocked(postsApi.create).mock.calls[0]?.[0]).not.toHaveProperty('media');
    expect(upload.uploadFile).not.toHaveBeenCalled();
  });
});

describe('Create post: tags', () => {
  it('a normal post needs no tag, and sends none', async () => {
    const { user, text } = await open();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    expect(screen.getByRole('heading', { name: 'Tags (optional)' })).toBeInTheDocument();
    await user.type(text, 'Words only');
    await user.click(submit());
    await waitFor(() => expect(postsApi.create).toHaveBeenCalled());
    expect(vi.mocked(postsApi.create).mock.calls[0]?.[0]).not.toHaveProperty('tags');
  });

  it('a question for help needs words and at least one tag (a tap on a suggestion is enough)', async () => {
    const { user, text, photoInput } = await open();
    await user.click(screen.getByRole('button', { name: 'Ask for help' }));
    expect(screen.getByRole('heading', { name: 'Tags (add at least one)' })).toBeInTheDocument();
    await user.upload(photoInput, [jpg('a.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(submit()).toBeDisabled(); // no words
    await user.type(text, 'Where is AIMA?');
    expect(submit()).toBeDisabled(); // no tag
    await user.click(await screen.findByRole('button', { name: '#aima' }));
    expect(submit()).toBeEnabled();
  });

  it('a #tag written inside the words counts as the tag of a question', async () => {
    const { user, text } = await open();
    await user.click(screen.getByRole('button', { name: 'Ask for help' }));
    await user.type(text, 'I need a #room in Lisbon');
    expect(submit()).toBeEnabled();
    expect(screen.getByRole('list', { name: 'Tags of this post' })).toHaveTextContent('#room');
  });

  it('sends the tags of the box as words; the server reads the ones in the text with the same rule', async () => {
    const { user, text } = await open();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    await user.type(text, 'Looking for a #job');
    await user.type(screen.getByRole('textbox', { name: 'Add a tag' }), 'Room{Enter}');
    await user.click(await screen.findByRole('button', { name: '#nif' }));
    await user.click(submit());
    await waitFor(() => expect(postsApi.create).toHaveBeenCalled());
    expect(vi.mocked(postsApi.create).mock.calls[0]?.[0]).toMatchObject({ text: 'Looking for a #job', tags: ['Room', 'nif'] });
  });

  it('"?tag=nif" (the shortcuts of the home screen) starts with that tag chosen', async () => {
    const { text } = await open('/post/new?kind=help&tag=nif');
    expect(screen.getByRole('list', { name: 'Tags of this post' })).toHaveTextContent('#nif');
    expect(screen.getByRole('button', { name: 'Ask for help', pressed: true })).toBeInTheDocument();
    expect(text).toHaveValue('');
  });

  it('an old address "?topic=housing" still works: it becomes the tag #room', async () => {
    await open('/post/new?kind=help&topic=housing');
    expect(screen.getByRole('list', { name: 'Tags of this post' })).toHaveTextContent('#room');
  });

  it('a tag from the address that is not usable is ignored', async () => {
    await open('/post/new?tag=porn');
    expect(screen.queryByRole('list', { name: 'Tags of this post' })).not.toBeInTheDocument();
  });

  it('refuses a blocked word written as a tag in the words, and says which one', async () => {
    const { user, text } = await open();
    await user.type(text, 'Cheap #porn here');
    expect(await screen.findByRole('alert')).toHaveTextContent('The tag #porn cannot be used. Please take it out of your text.');
    expect(submit()).toBeDisabled();
    await user.clear(text);
    await user.type(text, 'Fine');
    expect(submit()).toBeEnabled();
  });

  it('more than five tags (box and words together) cannot be posted', async () => {
    const { user, text } = await open();
    await user.type(text, '#aa #bb #cc #dd #ee #ff');
    expect(await screen.findByRole('alert')).toHaveTextContent('A post can have up to 5 tags. Remove a tag or a #word from your text.');
    expect(submit()).toBeDisabled();
  });

  it.each([
    ['blocked_tag', 'This word cannot be used as a tag. Please choose another word.'],
    ['bad_tag', 'One of the tags is not allowed. Use 2 to 30 letters or numbers, with no spaces.'],
    ['too_many_tags', 'A post can have up to 5 tags. Remove some and try again.'],
    ['sensitive_data', 'Please remove numbers like passport, residence card, tax or bank details. Never share them in public.'],
  ])('shows the words for the answer "%s" of the server', async (code, message) => {
    const { user, text } = await open();
    vi.mocked(postsApi.create).mockRejectedValue(new ApiError(400, code, 'x'));
    await user.type(text, 'Hello');
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});
