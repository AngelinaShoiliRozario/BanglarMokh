import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkFile, MAX_BYTES, shrinkImage, shrinkSize, SHRINK_MAX_SIDE } from './upload';

const blob = (size: number, type: string) => new Blob([new Uint8Array(size)], { type });

describe('checkFile (quick check before a file is sent)', () => {
  it('accepts normal pictures, videos and voice notes', () => {
    expect(checkFile('image', blob(1000, 'image/png'))).toBeNull();
    expect(checkFile('image', blob(1000, 'image/jpeg'))).toBeNull();
    expect(checkFile('video', blob(1000, 'video/mp4'))).toBeNull();
    expect(checkFile('audio', blob(1000, 'audio/webm;codecs=opus'))).toBeNull();
  });

  it('refuses an empty file', () => {
    expect(checkFile('image', blob(0, 'image/png'))).toBe('empty');
  });

  it('refuses types that are not on the list (an SVG picture can carry a script)', () => {
    expect(checkFile('image', blob(1000, 'image/svg+xml'))).toBe('notAllowed');
    expect(checkFile('image', blob(1000, 'text/html'))).toBe('notAllowed');
    expect(checkFile('image', blob(1000, ''))).toBe('notAllowed');
    expect(checkFile('video', blob(1000, 'video/quicktime'))).toBe('notAllowed');
    expect(checkFile('audio', blob(1000, 'image/png'))).toBe('notAllowed');
  });

  it('refuses a file that is bigger than the limit', () => {
    expect(checkFile('image', blob(MAX_BYTES.image + 1, 'image/png'))).toBe('tooBig');
    expect(checkFile('image', blob(MAX_BYTES.image, 'image/png'))).toBeNull();
  });
});

describe('shrinkSize (which photos are made smaller, and how much)', () => {
  const MB = 1024 * 1024;

  it('shrinks a big phone photo to 1600 pixels on the long side and keeps its shape', () => {
    expect(shrinkSize(4000, 3000, 4 * MB)).toEqual({ width: 1600, height: 1200 });
    expect(shrinkSize(3000, 4000, 4 * MB)).toEqual({ width: 1200, height: 1600 });
  });

  it('never makes a photo bigger', () => {
    expect(shrinkSize(800, 600, 5 * MB)).toEqual({ width: 800, height: 600 });
  });

  it('leaves a small, light photo alone (shrinking it again would only lose quality)', () => {
    expect(shrinkSize(1200, 900, 300_000)).toBeNull();
    expect(shrinkSize(SHRINK_MAX_SIDE, 900, 1.4 * MB)).toBeNull();
  });

  it('does not guess when the size is not known', () => {
    expect(shrinkSize(0, 0, 5 * MB)).toBeNull();
    expect(shrinkSize(Number.NaN, 100, 5 * MB)).toBeNull();
  });
});

describe('shrinkImage (in the browser)', () => {
  const realImage = globalThis.Image;
  let drawn: { width: number; height: number } | null;
  let outputBytes: number;

  /** A picture that loads at once with the size given, and a canvas that "makes" a JPEG of the size chosen below. */
  function fakeBrowser(width: number, height: number) {
    drawn = null;
    class FakeImage {
      naturalWidth = width;
      naturalHeight = height;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', FakeImage);
    const real = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag !== 'canvas') return real(tag);
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ fillStyle: '', fillRect: () => {}, drawImage: () => (drawn = { width: canvas.width, height: canvas.height }) }),
        toBlob: (done: (b: Blob | null) => void) => done(new Blob([new Uint8Array(outputBytes)], { type: 'image/jpeg' })),
      };
      return canvas as unknown as HTMLElement;
    }) as typeof document.createElement);
  }

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    outputBytes = 400_000;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    globalThis.Image = realImage;
  });

  const photo = (bytes: number, name = 'IMG_0001.HEIC.png') => new File([new Uint8Array(bytes)], name, { type: 'image/png', lastModified: 123 });

  it('turns a big photo into a smaller JPEG of 1600 pixels, with a new name and the same date', async () => {
    fakeBrowser(4000, 3000);
    const original = photo(4 * 1024 * 1024);
    const out = await shrinkImage(original);
    expect(out).not.toBe(original);
    expect(out.type).toBe('image/jpeg');
    expect(out.name).toBe('IMG_0001.HEIC.jpg');
    expect(out.size).toBe(400_000);
    expect(out.lastModified).toBe(123);
    expect(drawn).toEqual({ width: 1600, height: 1200 });
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('sends the original when the picture is already small', async () => {
    fakeBrowser(1000, 700);
    const original = photo(200_000);
    expect(await shrinkImage(original)).toBe(original);
    expect(drawn).toBeNull();
  });

  it('sends the original when the new file would not be smaller', async () => {
    fakeBrowser(4000, 3000);
    outputBytes = 6 * 1024 * 1024;
    const original = photo(4 * 1024 * 1024);
    expect(await shrinkImage(original)).toBe(original);
  });

  it('sends the original when the browser cannot read the picture', async () => {
    vi.stubGlobal(
      'Image',
      class {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onerror?.());
        }
      },
    );
    const original = photo(4 * 1024 * 1024);
    expect(await shrinkImage(original)).toBe(original);
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('sends the original when anything throws', async () => {
    fakeBrowser(4000, 3000);
    vi.spyOn(document, 'createElement').mockImplementation(() => {
      throw new Error('no canvas');
    });
    const original = photo(4 * 1024 * 1024);
    expect(await shrinkImage(original)).toBe(original);
  });
});
