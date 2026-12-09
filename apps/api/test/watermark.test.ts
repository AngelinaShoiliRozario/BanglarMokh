import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { MarkError, markedCopy, numberCard } from '../src/lib/watermark.js';
import { makePaperPhoto } from './helpers.js';

const toJpeg = async () => sharp(await makePaperPhoto(600, 400)).jpeg().toBuffer();

describe('the marked copy', () => {
  it('draws the mark over the whole picture and returns a new JPEG', async () => {
    const original = await toJpeg();
    const out = await markedCopy(original, 'Acme & Sons Lda · 2026-12-10 · ab12cd34');
    const meta = await sharp(out).metadata();
    expect(meta).toMatchObject({ format: 'jpeg', width: 600, height: 400 });
    expect(out.equals(original)).toBe(false);
    // look at the four quarters of the picture: each one must have changed (the mark is repeated everywhere)
    const a = await sharp(original).raw().toBuffer();
    const b = await sharp(out).raw().toBuffer();
    const quarters = [0, 1, 2, 3].map((q) => {
      let changed = 0;
      for (let y = (q >> 1) * 200; y < (q >> 1) * 200 + 200; y += 2) for (let x = (q & 1) * 300; x < (q & 1) * 300 + 300; x += 2) {
        const i = (y * 600 + x) * 3;
        if (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) > 25) changed += 1;
      }
      return changed;
    });
    for (const c of quarters) expect(c).toBeGreaterThan(80);
  });

  it('makes a big photo smaller and keeps no hidden data of the original', async () => {
    const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#cccccc' } }).jpeg().withExif({ IFD0: { Copyright: 'SECRET-OWNER' } }).toBuffer();
    expect(big.includes(Buffer.from('SECRET-OWNER'))).toBe(true);
    const out = await markedCopy(big, 'Company · 2026-12-10 · 12345678');
    expect((await sharp(out).metadata()).width).toBe(1600);
    expect(out.includes(Buffer.from('SECRET-OWNER'))).toBe(false);
  });

  it('escapes the company name, so a name with < or & cannot break the picture', async () => {
    const out = await markedCopy(await toJpeg(), '<script>alert(1)</script> & "Co" · 2026-12-10 · abcd1234');
    expect((await sharp(out).metadata()).format).toBe('jpeg');
  });

  it('refuses to return a copy when the mark cannot be drawn', async () => {
    await expect(markedCopy(await toJpeg(), '     ')).rejects.toBeInstanceOf(MarkError);
    await expect(numberCard('NIF', '123456789', '   ')).rejects.toBeInstanceOf(MarkError);
  });

  it('makes a picture of a number with the same mark', async () => {
    const out = await numberCard('NIF', '123456789', 'Acme · 2026-12-10 · ab12cd34');
    expect(await sharp(out).metadata()).toMatchObject({ format: 'jpeg', width: 1000, height: 560 });
  });
});
