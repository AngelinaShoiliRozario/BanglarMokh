import type { Post } from '@banglarmokh/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { groupsApi, postsApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import * as upload from '@/lib/upload';
import { loginAsMe, renderApp } from '@/test-utils';
import { CreatePost } from './CreatePost';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return { ...actual, postsApi: { ...actual.postsApi, create: vi.fn() }, groupsApi: { ...actual.groupsApi, list: vi.fn() } };
});
vi.mock('@/lib/upload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/upload')>();
  return { ...actual, uploadFile: vi.fn(), readImageSize: vi.fn(), readVideoDuration: vi.fn() };
});

const jpg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const mp4 = (name = 'clip.mp4') => new File(['x'], name, { type: 'video/mp4' });
const hex = (n: number) => `/uploads/${n.toString(16).padStart(32, '0')}.webp`;

let blobs = 0;

beforeEach(() => {
  blobs = 0;
  URL.createObjectURL = vi.fn(() => `blob:http://localhost/${++blobs}`);
  URL.revokeObjectURL = vi.fn();
  vi.mocked(groupsApi.list).mockReset().mockResolvedValue({ items: [] });
  vi.mocked(postsApi.create).mockReset();
  let uploads = 0;
  vi.mocked(upload.uploadFile).mockReset().mockImplementation(async () => hex(++uploads));
  vi.mocked(upload.readImageSize).mockReset().mockResolvedValue({ width: 1600, height: 1000 });
  vi.mocked(upload.readVideoDuration).mockReset().mockResolvedValue(12);
  loginAsMe();
});

async function open() {
  const user = userEvent.setup({ applyAccept: false });
  const view = await renderApp(<CreatePost />, '/post/new');
  const photoInput = view.container.querySelector<HTMLInputElement>('input[type="file"][accept*="image"]')!;
  const videoInput = view.container.querySelector<HTMLInputElement>('input[type="file"][accept*="video"]')!;
  const text = screen.getByRole('textbox', { name: 'Post text' });
  return { user, photoInput, videoInput, text, ...view };
}

/** The "Post" button of the top bar. (The "Post" tab of the Post / Ask for help switch has the same name, but it is a toggle.) */
const submit = () => screen.getAllByRole('button', { name: 'Post' }).find((b) => !b.hasAttribute('aria-pressed'))!;

const thumbs = () => screen.queryAllByRole('button', { name: /^Remove photo \d+$/ });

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

  it('shows a thumbnail for every chosen photo, with a count, and each can be removed', async () => {
    const { user, photoInput } = await open();
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg'), jpg('c.jpg')]);
    await waitFor(() => expect(thumbs()).toHaveLength(3));
    expect(screen.getByText('3 of 10 photos')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove photo 2' }));
    expect(thumbs()).toHaveLength(2);
    expect(screen.getByText('2 of 10 photos')).toBeInTheDocument();
    // The temporary address of the removed photo is given back to the browser.
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('photos can be added in more than one go with "Add more photos"', async () => {
    const { user, photoInput } = await open();
    await user.upload(photoInput, [jpg('a.jpg')]);
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Add more photos' })).toBeInTheDocument();
    await user.upload(photoInput, [jpg('b.jpg'), jpg('c.jpg')]);
    await waitFor(() => expect(thumbs()).toHaveLength(3));
  });

  it('never keeps more than ten photos, says how many were left out, and hides "Add more"', async () => {
    const { user, photoInput } = await open();
    await user.upload(photoInput, Array.from({ length: 12 }, (_, i) => jpg(`p${i}.jpg`)));
    await waitFor(() => expect(thumbs()).toHaveLength(10));
    expect(screen.getByText('You can add up to 10 photos. 2 photos were not added.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add more photos' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Photo' })).toBeDisabled();
  });

  it('skips a file that is not a photo we allow, tells why, and keeps the good ones', async () => {
    const { user, photoInput } = await open();
    await user.upload(photoInput, [jpg('good.jpg'), new File(['x'], 'evil.svg', { type: 'image/svg+xml' }), new File(['x'], 'doc.pdf', { type: 'application/pdf' })]);
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    expect(screen.getByRole('alert')).toHaveTextContent('This file type is not allowed');
  });

  it('a photo that is too big is skipped with its own message', async () => {
    const { user, photoInput } = await open();
    const big = new File(['x'], 'big.jpg', { type: 'image/jpeg' });
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
    await user.upload(photoInput, [big]);
    expect(await screen.findByRole('alert')).toHaveTextContent(/too big|too large|10 ?MB/i);
    expect(thumbs()).toHaveLength(0);
  });

  it('the same file chosen twice is added once', async () => {
    const { user, photoInput } = await open();
    const file = jpg('same.jpg');
    await user.upload(photoInput, [file, file]);
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    await user.upload(photoInput, [file]);
    expect(thumbs()).toHaveLength(1);
  });
});

describe('Create post: a video replaces photos, photos replace a video', () => {
  it('a video chosen after photos removes the photos and says so', async () => {
    const { user, photoInput, videoInput } = await open();
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg')]);
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    await user.upload(videoInput, mp4());
    expect(await screen.findByLabelText('Selected video')).toBeInTheDocument();
    expect(thumbs()).toHaveLength(0);
    expect(screen.getByRole('status')).toHaveTextContent('The photos were removed. A post can have photos or one video.');
  });

  it('photos chosen after a video remove the video and say so', async () => {
    const { user, photoInput, videoInput } = await open();
    await user.upload(videoInput, mp4());
    await screen.findByLabelText('Selected video');
    await user.upload(photoInput, [jpg('a.jpg')]);
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    expect(screen.queryByLabelText('Selected video')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('The video was removed. A post can have photos or one video.');
  });
});

describe('Create post: Preview', () => {
  it('is switched off while there is nothing to preview', async () => {
    const { user, text } = await open();
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled();
    await user.type(text, 'Hello');
    expect(screen.getByRole('button', { name: 'Preview' })).toBeEnabled();
  });

  it('shows the real post card with the words, the name and every chosen photo, and sends nothing', async () => {
    const { user, text, photoInput } = await open();
    await user.type(text, 'Our trip to Sintra');
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg'), jpg('c.jpg'), jpg('d.jpg')]);
    await waitFor(() => expect(thumbs()).toHaveLength(4));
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
    // Nothing can be tapped inside the preview, and nothing was uploaded or posted.
    expect(card.closest('[inert]')).not.toBeNull();
    expect(upload.uploadFile).not.toHaveBeenCalled();
    expect(postsApi.create).not.toHaveBeenCalled();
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

  it('"Post now" is off when the post cannot be sent yet (a question needs a topic)', async () => {
    const { user, text } = await open();
    await user.click(screen.getByRole('button', { name: 'Ask for help' }));
    await user.type(text, 'Where is AIMA?');
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    const dialog = await screen.findByRole('dialog', { name: 'Post preview' });
    expect(within(dialog).getByRole('button', { name: 'Post now' })).toBeDisabled();
  });
});

describe('Create post: sending', () => {
  it('uploads the photos one after the other and sends them in the order shown', async () => {
    const { user, text, photoInput } = await open();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    await user.type(text, 'Three photos');
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg'), jpg('c.jpg')]);
    await waitFor(() => expect(thumbs()).toHaveLength(3));
    await user.click(screen.getByRole('button', { name: 'Remove photo 1' }));
    await user.click(submit());

    await waitFor(() => expect(postsApi.create).toHaveBeenCalledTimes(1));
    expect(upload.uploadFile).toHaveBeenCalledTimes(2);
    expect(vi.mocked(upload.uploadFile).mock.calls.map((c) => [c[0], c[2]])).toEqual([
      ['image', 'b.jpg'],
      ['image', 'c.jpg'],
    ]);
    expect(postsApi.create).toHaveBeenCalledWith({
      kind: 'post',
      text: 'Three photos',
      audience: 'public',
      media: [
        { type: 'image', url: hex(1) },
        { type: 'image', url: hex(2) },
      ],
    });
  });

  it('says which photo is being uploaded', async () => {
    const { user, text, photoInput } = await open();
    let release: (url: string) => void = () => {};
    vi.mocked(upload.uploadFile)
      .mockReset()
      .mockResolvedValueOnce(hex(1))
      .mockImplementationOnce(() => new Promise<string>((resolve) => (release = resolve)));
    await user.type(text, 'Slow');
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg')]);
    await waitFor(() => expect(thumbs()).toHaveLength(2));
    await user.click(submit());
    expect(await screen.findByText('Uploading photo 2 of 2...')).toBeInTheDocument();
    // While sending, nothing can be removed or added.
    expect(screen.getByRole('button', { name: 'Remove photo 1' })).toBeDisabled();
    vi.mocked(postsApi.create).mockResolvedValue(savedPost());
    release(hex(2));
    await waitFor(() => expect(postsApi.create).toHaveBeenCalled());
  });

  it('when posting fails after the upload, trying again does not upload the photos again', async () => {
    const { user, text, photoInput } = await open();
    vi.mocked(postsApi.create).mockRejectedValueOnce(new ApiError(500, 'internal', 'Something went wrong. Please try again.')).mockResolvedValueOnce(savedPost());
    await user.type(text, 'Retry');
    await user.upload(photoInput, [jpg('a.jpg'), jpg('b.jpg')]);
    await waitFor(() => expect(thumbs()).toHaveLength(2));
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
    await waitFor(() => expect(thumbs()).toHaveLength(1));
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

  it('a question for help still needs words, and a topic, even with a photo', async () => {
    const { user, text, photoInput } = await open();
    await user.click(screen.getByRole('button', { name: 'Ask for help' }));
    await user.upload(photoInput, [jpg('a.jpg')]);
    await waitFor(() => expect(thumbs()).toHaveLength(1));
    expect(submit()).toBeDisabled();
    await user.type(text, 'Where is AIMA?');
    expect(submit()).toBeDisabled(); // still no topic
    await user.click(screen.getByRole('button', { name: 'Papers' }));
    expect(submit()).toBeEnabled();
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
