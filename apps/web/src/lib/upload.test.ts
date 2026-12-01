import { describe, expect, it } from 'vitest';
import { checkFile, MAX_BYTES } from './upload';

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
