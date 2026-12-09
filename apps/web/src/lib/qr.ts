import { encode } from 'uqr';

export interface QrShape {
  /** The side of the square, in small squares ("modules"), quiet border included. */
  size: number;
  /** One SVG path with every dark module in it. It holds only numbers and the letters M, h, v, z: there is nothing in it to run. */
  path: string;
}

/**
 * Turns a text into the dark squares of a QR code, made on the phone itself. The text (a private address) is never sent to a
 * website that draws QR codes, so nobody else sees it. Level M repairs up to 15% of damage, which survives a worn print or a
 * smudged screen.
 */
export function qrShape(text: string): QrShape {
  const { data, size } = encode(text, { ecc: 'M', border: 2 });
  const parts: string[] = [];
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!data[y]?.[x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < size && data[y]?.[x]) x++;
      parts.push(`M${start} ${y}h${x - start}v1h-${x - start}z`);
    }
  }
  return { size, path: parts.join('') };
}
