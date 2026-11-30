/**
 * Work out what a file REALLY is by reading its first bytes.
 * We never trust the file name or the Content-Type that the browser sends: both are easy to fake.
 */
export type UploadKind = 'image' | 'video' | 'audio';

export type Detected =
  | { kind: 'image'; format: 'jpeg' | 'png' | 'webp' }
  | { kind: 'video'; ext: 'mp4' | 'webm' }
  | { kind: 'audio'; ext: 'm4a' | 'ogg' | 'webm' };

const startsWith = (b: Buffer, bytes: number[], at = 0) => b.length >= at + bytes.length && bytes.every((v, i) => b[at + i] === v);
const ascii = (b: Buffer, from: number, to: number) => b.toString('latin1', from, to);

/** Picture formats that live inside an MP4-style box. They are not video, so we refuse them as video. */
const IMAGE_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'avif', 'avis']);
const AUDIO_BRANDS = new Set(['M4A ', 'M4B ', 'M4P ']);

export function detect(buf: Buffer, wanted: UploadKind): Detected | null {
  if (buf.length < 12) return null;

  if (wanted === 'image') {
    if (startsWith(buf, [0xff, 0xd8, 0xff])) return { kind: 'image', format: 'jpeg' };
    if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { kind: 'image', format: 'png' };
    if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WEBP') return { kind: 'image', format: 'webp' };
    return null; // SVG and GIF are refused on purpose (SVG can carry scripts)
  }

  const isBmff = ascii(buf, 4, 8) === 'ftyp';
  const brand = isBmff ? ascii(buf, 8, 12) : '';
  const isEbml = startsWith(buf, [0x1a, 0x45, 0xdf, 0xa3]); // WebM / Matroska
  const isOgg = ascii(buf, 0, 4) === 'OggS';

  if (wanted === 'video') {
    if (isEbml) return { kind: 'video', ext: 'webm' };
    if (isBmff && !IMAGE_BRANDS.has(brand) && !AUDIO_BRANDS.has(brand)) return { kind: 'video', ext: 'mp4' };
    return null;
  }

  // audio (voice messages): Chrome records WebM, Firefox records Ogg, Safari records MP4/M4A
  if (isOgg) return { kind: 'audio', ext: 'ogg' };
  if (isEbml) return { kind: 'audio', ext: 'webm' };
  if (isBmff && !IMAGE_BRANDS.has(brand)) return { kind: 'audio', ext: 'm4a' };
  return null;
}
