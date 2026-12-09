import sharp from 'sharp';

/**
 * The marked copy: what a company sees instead of the real file.
 * The copy is drawn on the server for ONE look. It carries the name of the company, the day and a short code of the share,
 * repeated over the whole picture, so a leaked screenshot can be traced. A screenshot cannot be stopped, but it is never anonymous.
 * If the mark cannot be drawn (for example the server has no fonts), NOTHING is returned: we never show an unmarked copy.
 */
export class MarkError extends Error {
  constructor() {
    super('The mark could not be drawn');
    this.name = 'MarkError';
  }
}

const MAX_SIDE = 1600;
const MAX_PIXELS = 40_000_000;
const FONT = 'DejaVu Sans, Liberation Sans, Arial, sans-serif';

const XML: Record<string, string> = { '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' };
const esc = (s: string): string => s.replace(/[<>&'"]/g, (c) => XML[c] ?? c);

/** A transparent picture with the mark repeated in rows, tilted. Only text: so an empty result means the text was not drawn. */
function markLayer(width: number, height: number, label: string): string {
  const size = Math.max(18, Math.round(Math.min(width, height) / 22));
  const stepX = Math.round(size * label.length * 0.64 + size * 2);
  const stepY = Math.round(size * 4);
  const items: string[] = [];
  let row = 0;
  for (let y = Math.round(stepY / 2); y < height + stepY; y += stepY, row += 1) {
    for (let x = (row % 2 === 0 ? 0 : -Math.round(stepX / 2)); x < width + stepX; x += stepX) {
      items.push(`<text x="${x}" y="${y}" transform="rotate(-28 ${x} ${y})">${esc(label)}</text>`);
    }
  }
  const stroke = Math.max(1, Math.round(size / 14));
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<g font-family="${FONT}" font-size="${size}" font-weight="700" fill="#000" fill-opacity="0.34" stroke="#fff" stroke-opacity="0.6" stroke-width="${stroke}" paint-order="stroke">${items.join('')}</g></svg>`
  );
}

/** True when the drawing has real ink in it (many visible pixels), so a blank result is caught. */
function hasInk(rgba: Buffer): boolean {
  let n = 0;
  for (let i = 3; i < rgba.length; i += 4) {
    if ((rgba[i] ?? 0) > 24 && ++n > 400) return true;
  }
  return false;
}

async function render(svg: string): Promise<{ data: Buffer; width: number; height: number }> {
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (!hasInk(data)) throw new MarkError();
  return { data, width: info.width, height: info.height };
}

/** A photo with the mark over it. The result is a new JPEG: the original bytes are never sent. */
export async function markedCopy(jpeg: Buffer, label: string): Promise<Buffer> {
  const { data: base, info } = await sharp(jpeg, { failOn: 'error', limitInputPixels: MAX_PIXELS })
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .toBuffer({ resolveWithObject: true });
  const mark = await render(markLayer(info.width, info.height, label));
  return sharp(base)
    .composite([{ input: mark.data, raw: { width: mark.width, height: mark.height, channels: 4 } }])
    .jpeg({ quality: 78 })
    .toBuffer();
}

/** A picture of a number the worker agreed to show (NIF, NISS), with the same mark. */
export async function numberCard(title: string, number: string, label: string): Promise<Buffer> {
  const width = 1000;
  const height = 560;
  const text =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<g font-family="${FONT}" fill="#0f172a"><text x="60" y="150" font-size="56" font-weight="700">${esc(title)}</text>` +
    `<text x="60" y="320" font-size="96" font-weight="700" letter-spacing="6">${esc(number)}</text></g></svg>`;
  const content = await render(text);
  const mark = await render(markLayer(width, height, label));
  return sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
    .composite([
      { input: content.data, raw: { width: content.width, height: content.height, channels: 4 } },
      { input: mark.data, raw: { width: mark.width, height: mark.height, channels: 4 } },
    ])
    .jpeg({ quality: 80 })
    .toBuffer();
}
