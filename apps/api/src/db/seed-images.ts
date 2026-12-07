/**
 * Demo pictures for the seed script. Every picture is drawn here from simple shapes, so there are no stock photos,
 * no copyright questions and no downloads. They are only for local development (the seed never runs in production).
 *
 * Each scene is a small SVG with no text, so it looks the same on every computer (no fonts needed).
 */
import sharp from 'sharp';

export type Scene = 'sunset' | 'azulejo' | 'shapla' | 'books' | 'dinner' | 'pitch' | 'hills' | 'coast' | 'rooftops' | 'room' | 'classroom' | 'bunting';

export const SCENES: readonly Scene[] = ['sunset', 'azulejo', 'shapla', 'books', 'dinner', 'pitch', 'hills', 'coast', 'rooftops', 'room', 'classroom', 'bunting'];

type Rand = () => number;
/** A small repeatable random generator: the same number always draws the same picture. */
function rng(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n: number) => n.toFixed(1);
const pick = <T>(r: Rand, list: readonly T[]): T => list[Math.floor(r() * list.length)]!;

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

function sunset(w: number, h: number, r: Rand): string {
  const sunX = w * (0.45 + r() * 0.25);
  const sunR = Math.min(w, h) * 0.12;
  const horizon = h * 0.6;
  let reflections = '';
  for (let i = 0; i < 9; i += 1) {
    const rw = sunR * 2.2 * (1 - i / 11);
    reflections += `<rect x="${f(sunX - rw / 2)}" y="${f(horizon + h * 0.025 + i * h * 0.035)}" width="${f(rw)}" height="${f(h * 0.011)}" rx="3" fill="#fff0b8" opacity="${f(0.7 - i * 0.06)}"/>`;
  }
  const tower = (x: number) =>
    `<rect x="${f(x)}" y="${f(horizon - h * 0.2)}" width="${f(w * 0.014)}" height="${f(h * 0.2)}" fill="#b5341f"/><rect x="${f(x - w * 0.006)}" y="${f(horizon - h * 0.21)}" width="${f(w * 0.026)}" height="${f(h * 0.012)}" fill="#b5341f"/>`;
  const bridgeA = w * 0.1;
  const bridgeB = w * 0.3;
  return svg(
    w,
    h,
    `<defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34265f"/><stop offset=".4" stop-color="#c8506e"/><stop offset=".72" stop-color="#f7a24e"/><stop offset="1" stop-color="#ffd98a"/></linearGradient>
      <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e98a58"/><stop offset=".5" stop-color="#7b4a7a"/><stop offset="1" stop-color="#2c2a5a"/></linearGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    <circle cx="${f(sunX)}" cy="${f(horizon - sunR * 0.35)}" r="${f(sunR * 1.8)}" fill="#fff0b8" opacity=".22"/>
    <circle cx="${f(sunX)}" cy="${f(horizon - sunR * 0.35)}" r="${f(sunR)}" fill="#fff6d2"/>
    <path d="M0 ${f(horizon)} L${f(w * 0.12)} ${f(horizon - h * 0.05)} L${f(w * 0.25)} ${f(horizon - h * 0.02)} L${f(w * 0.4)} ${f(horizon - h * 0.07)} L${f(w * 0.55)} ${f(horizon)} Z" fill="#3a2556" opacity=".55"/>
    <rect y="${f(horizon)}" width="${w}" height="${f(h - horizon)}" fill="url(#sea)"/>
    ${reflections}
    ${tower(bridgeA)}${tower(bridgeB)}
    <path d="M0 ${f(horizon - h * 0.02)} Q${f(w * 0.1)} ${f(horizon - h * 0.2)} ${f(bridgeA)} ${f(horizon - h * 0.2)} Q${f(w * 0.2)} ${f(horizon - h * 0.07)} ${f(bridgeB)} ${f(horizon - h * 0.2)} Q${f(w * 0.4)} ${f(horizon - h * 0.12)} ${f(w * 0.46)} ${f(horizon - h * 0.02)}" fill="none" stroke="#b5341f" stroke-width="3"/>
    <rect x="0" y="${f(horizon - h * 0.025)}" width="${f(w * 0.5)}" height="${f(h * 0.012)}" fill="#8a2a1a"/>`,
  );
}

function azulejo(w: number, h: number, r: Rand): string {
  const t = Math.round(Math.max(w, h) / 6);
  const blue = pick(r, ['#1f4e9c', '#24569f', '#1a447f']);
  return svg(
    w,
    h,
    `<defs><pattern id="tile" width="${t}" height="${t}" patternUnits="userSpaceOnUse">
      <rect width="${t}" height="${t}" fill="#f6f3ea"/>
      <rect x="3" y="3" width="${t - 6}" height="${t - 6}" rx="${f(t * 0.08)}" fill="none" stroke="${blue}" stroke-width="2" opacity=".55"/>
      <g transform="translate(${f(t / 2)} ${f(t / 2)})" fill="${blue}">
        <ellipse rx="${f(t * 0.1)}" ry="${f(t * 0.3)}"/><ellipse rx="${f(t * 0.1)}" ry="${f(t * 0.3)}" transform="rotate(45)" opacity=".8"/>
        <ellipse rx="${f(t * 0.1)}" ry="${f(t * 0.3)}" transform="rotate(90)"/><ellipse rx="${f(t * 0.1)}" ry="${f(t * 0.3)}" transform="rotate(135)" opacity=".8"/>
        <circle r="${f(t * 0.07)}" fill="#e5ab2e"/>
      </g>
      <circle cx="${f(t * 0.12)}" cy="${f(t * 0.12)}" r="${f(t * 0.04)}" fill="${blue}" opacity=".6"/><circle cx="${f(t * 0.88)}" cy="${f(t * 0.12)}" r="${f(t * 0.04)}" fill="${blue}" opacity=".6"/>
      <circle cx="${f(t * 0.12)}" cy="${f(t * 0.88)}" r="${f(t * 0.04)}" fill="${blue}" opacity=".6"/><circle cx="${f(t * 0.88)}" cy="${f(t * 0.88)}" r="${f(t * 0.04)}" fill="${blue}" opacity=".6"/>
    </pattern></defs>
    <rect width="${w}" height="${h}" fill="url(#tile)"/>
    <rect width="${w}" height="${h}" fill="none" stroke="#0e2d5c" stroke-width="10" opacity=".25"/>`,
  );
}

function shapla(w: number, h: number, r: Rand): string {
  let pads = '';
  for (let i = 0; i < 9; i += 1) {
    const x = r() * w;
    const y = r() * h;
    const rx = Math.min(w, h) * (0.12 + r() * 0.1);
    pads += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(rx * 0.7)}" fill="${pick(r, ['#1f8f62', '#17794f', '#2aa36f'])}" opacity=".92"/><path d="M${f(x)} ${f(y)} L${f(x + rx)} ${f(y - rx * 0.1)}" stroke="#0d6b57" stroke-width="2" opacity=".6"/>`;
  }
  const lily = (cx: number, cy: number, s: number) => {
    let petals = '';
    for (let i = 0; i < 10; i += 1) petals += `<ellipse cx="0" cy="${f(-s * 0.5)}" rx="${f(s * 0.17)}" ry="${f(s * 0.5)}" fill="${i % 2 ? '#ffffff' : '#fdf0f3'}" stroke="#f1c3cf" stroke-width="1.5" transform="rotate(${i * 36})"/>`;
    return `<g transform="translate(${f(cx)} ${f(cy)})">${petals}<circle r="${f(s * 0.14)}" fill="#e5ab2e"/></g>`;
  };
  const s = Math.min(w, h) * 0.34;
  return svg(
    w,
    h,
    `<defs><linearGradient id="pond" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f7a63"/><stop offset="1" stop-color="#083d33"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#pond)"/>${pads}${lily(w * 0.36, h * 0.4, s)}${lily(w * 0.7, h * 0.66, s * 0.8)}${lily(w * 0.2, h * 0.78, s * 0.55)}`,
  );
}

function books(w: number, h: number, r: Rand): string {
  const colors = ['#0a5c45', '#d13c28', '#e5ab2e', '#2f6aa3', '#5b3a86', '#f4efe3', '#b87500', '#1f8f62'];
  const shelves = 3;
  const shelfH = h / shelves;
  let out = `<rect width="${w}" height="${h}" fill="#6e4325"/>`;
  for (let s = 0; s < shelves; s += 1) {
    const base = (s + 1) * shelfH - 14;
    out += `<rect x="0" y="${f(s * shelfH + 8)}" width="${w}" height="${f(shelfH - 22)}" fill="#4e2f19"/>`;
    let x = w * 0.03;
    while (x < w * 0.95) {
      const bw = w * (0.03 + r() * 0.035);
      const bh = shelfH * (0.5 + r() * 0.36);
      const c = pick(r, colors);
      out += `<rect x="${f(x)}" y="${f(base - bh)}" width="${f(bw)}" height="${f(bh)}" rx="3" fill="${c}"/><rect x="${f(x + bw * 0.15)}" y="${f(base - bh + bh * 0.12)}" width="${f(bw * 0.7)}" height="${f(bh * 0.07)}" fill="#ffffff" opacity=".55"/><rect x="${f(x + bw * 0.15)}" y="${f(base - bh * 0.28)}" width="${f(bw * 0.7)}" height="${f(bh * 0.04)}" fill="#ffffff" opacity=".4"/>`;
      x += bw + w * 0.004;
    }
    out += `<rect x="0" y="${f(base)}" width="${w}" height="14" fill="#8a5a33"/>`;
  }
  return svg(w, h, out);
}

function dinner(w: number, h: number, r: Rand): string {
  const food = ['#e8a33d', '#c0392b', '#f4efe3', '#6aa84f', '#b87500', '#e5ab2e'];
  let out = `<rect width="${w}" height="${h}" fill="#0f5a45"/>`;
  for (let i = -h; i < w + h; i += 46) out += `<path d="M${i} 0 L${i + h} ${h}" stroke="#14705a" stroke-width="10" opacity=".55"/>`;
  const cols = w > h ? 3 : 2;
  const rows = w > h ? 2 : 3;
  const cw = w / cols;
  const ch = h / rows;
  for (let cy = 0; cy < rows; cy += 1) {
    for (let cx = 0; cx < cols; cx += 1) {
      const x = cw * (cx + 0.5) + (r() - 0.5) * cw * 0.12;
      const y = ch * (cy + 0.5) + (r() - 0.5) * ch * 0.12;
      const d = Math.min(cw, ch) * 0.4;
      out += `<circle cx="${f(x + 6)}" cy="${f(y + 8)}" r="${f(d)}" fill="#000" opacity=".22"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(d)}" fill="#fbf7ee"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(d * 0.78)}" fill="none" stroke="#d9cdb6" stroke-width="3"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(d * 0.6)}" fill="${pick(r, food)}"/>`;
      for (let k = 0; k < 5; k += 1) out += `<circle cx="${f(x + (r() - 0.5) * d)}" cy="${f(y + (r() - 0.5) * d)}" r="${f(d * 0.09)}" fill="${pick(r, food)}"/>`;
    }
  }
  return svg(w, h, out);
}

function pitch(w: number, h: number, r: Rand): string {
  let out = `<rect width="${w}" height="${h}" fill="#2e8b57"/>`;
  const stripes = 8;
  for (let i = 0; i < stripes; i += 2) out += `<rect x="0" y="${f((i * h) / stripes)}" width="${w}" height="${f(h / stripes)}" fill="#33a063"/>`;
  const m = Math.min(w, h) * 0.06;
  out += `<rect x="${f(m)}" y="${f(m)}" width="${f(w - 2 * m)}" height="${f(h - 2 * m)}" fill="none" stroke="#fff" stroke-width="5"/><line x1="${f(m)}" y1="${f(h / 2)}" x2="${f(w - m)}" y2="${f(h / 2)}" stroke="#fff" stroke-width="5"/><circle cx="${f(w / 2)}" cy="${f(h / 2)}" r="${f(Math.min(w, h) * 0.13)}" fill="none" stroke="#fff" stroke-width="5"/><circle cx="${f(w / 2)}" cy="${f(h / 2)}" r="8" fill="#fff"/>`;
  out += `<rect x="${f(w * 0.3)}" y="${f(m)}" width="${f(w * 0.4)}" height="${f(h * 0.14)}" fill="none" stroke="#fff" stroke-width="5"/><rect x="${f(w * 0.3)}" y="${f(h - m - h * 0.14)}" width="${f(w * 0.4)}" height="${f(h * 0.14)}" fill="none" stroke="#fff" stroke-width="5"/>`;
  for (let i = 0; i < 10; i += 1) {
    const x = m * 2 + r() * (w - m * 4);
    const y = m * 2 + r() * (h - m * 4);
    const c = i < 5 ? '#d13c28' : '#2f6aa3';
    out += `<ellipse cx="${f(x + 4)}" cy="${f(y + Math.min(w, h) * 0.03)}" rx="${f(Math.min(w, h) * 0.026)}" ry="${f(Math.min(w, h) * 0.012)}" fill="#000" opacity=".25"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(Math.min(w, h) * 0.028)}" fill="${c}"/><circle cx="${f(x)}" cy="${f(y - Math.min(w, h) * 0.04)}" r="${f(Math.min(w, h) * 0.016)}" fill="#f1c9a5"/>`;
  }
  out += `<circle cx="${f(w * 0.55)}" cy="${f(h * 0.52)}" r="${f(Math.min(w, h) * 0.014)}" fill="#fff" stroke="#222" stroke-width="2"/>`;
  return svg(w, h, out);
}

function hills(w: number, h: number, r: Rand): string {
  const layer = (y: number, amp: number, color: string) => {
    let d = `M0 ${f(h)} L0 ${f(y)}`;
    const steps = 6;
    for (let i = 1; i <= steps; i += 1) d += ` Q${f(((i - 0.5) * w) / steps)} ${f(y - amp * (0.4 + r() * 0.9))} ${f((i * w) / steps)} ${f(y + (r() - 0.5) * amp * 0.5)}`;
    return `<path d="${d} L${w} ${h} Z" fill="${color}"/>`;
  };
  const tx = w * (0.55 + r() * 0.2);
  const ty = h * 0.7;
  const tree = `<g transform="translate(${f(tx)} ${f(ty)})"><rect x="-6" y="0" width="12" height="${f(h * 0.14)}" fill="#6b4423"/><circle cx="0" cy="-8" r="${f(h * 0.09)}" fill="#5f7a2e"/><circle cx="${f(-h * 0.07)}" cy="2" r="${f(h * 0.065)}" fill="#6b8a35"/><circle cx="${f(h * 0.07)}" cy="2" r="${f(h * 0.065)}" fill="#557027"/></g>`;
  return svg(
    w,
    h,
    `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb6e3"/><stop offset="1" stop-color="#f4e8c8"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/><circle cx="${f(w * 0.2)}" cy="${f(h * 0.2)}" r="${f(h * 0.08)}" fill="#fff6d2"/>
    <ellipse cx="${f(w * 0.6)}" cy="${f(h * 0.2)}" rx="${f(w * 0.12)}" ry="${f(h * 0.035)}" fill="#fff" opacity=".85"/><ellipse cx="${f(w * 0.68)}" cy="${f(h * 0.17)}" rx="${f(w * 0.08)}" ry="${f(h * 0.03)}" fill="#fff" opacity=".85"/>
    ${layer(h * 0.5, h * 0.1, '#d6b768')}${layer(h * 0.62, h * 0.09, '#c4a14a')}${tree}${layer(h * 0.8, h * 0.08, '#a8842f')}`,
  );
}

function coast(w: number, h: number, r: Rand): string {
  const horizon = h * 0.45;
  let waves = '';
  for (let i = 0; i < 12; i += 1) {
    const y = horizon + h * 0.05 + i * h * 0.04;
    const x = r() * w * 0.7;
    waves += `<path d="M${f(x)} ${f(y)} q${f(w * 0.03)} -${f(h * 0.012)} ${f(w * 0.06)} 0 t${f(w * 0.06)} 0" fill="none" stroke="#fff" stroke-width="3" opacity=".5"/>`;
  }
  const cliffX = w * 0.55;
  return svg(
    w,
    h,
    `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6fb4e8"/><stop offset="1" stop-color="#d9efff"/></linearGradient><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a9aa8"/><stop offset="1" stop-color="#0b4f78"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/><circle cx="${f(w * 0.2)}" cy="${f(h * 0.2)}" r="${f(h * 0.07)}" fill="#fff4c2"/>
    <rect y="${f(horizon)}" width="${w}" height="${f(h - horizon)}" fill="url(#sea)"/>${waves}
    <path d="M${f(cliffX)} ${f(h)} L${f(cliffX)} ${f(h * 0.5)} Q${f(cliffX + w * 0.1)} ${f(h * 0.4)} ${f(w)} ${f(h * 0.38)} L${w} ${f(h)} Z" fill="#d98a3a"/>
    <path d="M${f(cliffX + w * 0.04)} ${f(h)} L${f(cliffX + w * 0.04)} ${f(h * 0.62)} Q${f(cliffX + w * 0.12)} ${f(h * 0.54)} ${f(w)} ${f(h * 0.52)} L${w} ${f(h)} Z" fill="#c4742a"/>
    <path d="M${f(cliffX + w * 0.1)} ${f(h)} L${f(cliffX + w * 0.1)} ${f(h * 0.78)} Q${f(cliffX + w * 0.18)} ${f(h * 0.7)} ${f(w)} ${f(h * 0.7)} L${w} ${f(h)} Z" fill="#a85f20"/>
    <path d="M${f(w * 0.28)} ${f(h)} L${f(w * 0.28)} ${f(h * 0.7)} Q${f(w * 0.34)} ${f(h * 0.6)} ${f(w * 0.4)} ${f(h * 0.7)} L${f(w * 0.4)} ${f(h)} Z" fill="#b8692a"/><path d="M${f(w * 0.3)} ${f(h)} Q${f(w * 0.34)} ${f(h * 0.8)} ${f(w * 0.38)} ${f(h)} Z" fill="#0b4f78"/>
    <path d="M0 ${f(h * 0.94)} Q${f(w * 0.25)} ${f(h * 0.88)} ${f(w * 0.5)} ${f(h * 0.94)} T${w} ${f(h * 0.94)} L${w} ${f(h)} L0 ${f(h)} Z" fill="#fff" opacity=".35"/>`,
  );
}

function rooftops(w: number, h: number, r: Rand): string {
  const walls = ['#f2d9a8', '#e9c6a0', '#f4e4c1', '#e0b38c', '#d8e2d0'];
  let out = `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#86c2ea"/><stop offset="1" stop-color="#fbe5c0"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#sky)"/>`;
  const street = h * 0.86;
  let x = -w * 0.02;
  while (x < w) {
    const bw = w * (0.17 + r() * 0.1);
    const bh = h * (0.34 + r() * 0.3);
    const top = street - bh;
    out += `<rect x="${f(x)}" y="${f(top)}" width="${f(bw)}" height="${f(bh)}" fill="${pick(r, walls)}"/><path d="M${f(x - 6)} ${f(top)} L${f(x + bw * 0.5)} ${f(top - bh * 0.18)} L${f(x + bw + 6)} ${f(top)} Z" fill="#c4572f"/>`;
    const cols = 3;
    const rowsN = Math.max(2, Math.floor(bh / (h * 0.11)));
    for (let ry = 0; ry < rowsN; ry += 1) {
      for (let c = 0; c < cols; c += 1) {
        const wx = x + bw * (0.12 + c * 0.3);
        const wy = top + bh * 0.1 + ry * (bh * 0.8 / rowsN);
        out += `<rect x="${f(wx)}" y="${f(wy)}" width="${f(bw * 0.18)}" height="${f(bh * 0.5 / rowsN)}" rx="3" fill="${r() > 0.35 ? '#2f4f6f' : '#f5c95a'}"/>`;
      }
    }
    x += bw + w * 0.005;
  }
  out += `<rect y="${f(street)}" width="${w}" height="${f(h - street)}" fill="#8f8a80"/><rect x="${f(w * 0.3)}" y="${f(street - h * 0.1)}" width="${f(w * 0.34)}" height="${f(h * 0.1)}" rx="10" fill="#f0b323"/><rect x="${f(w * 0.33)}" y="${f(street - h * 0.085)}" width="${f(w * 0.28)}" height="${f(h * 0.04)}" rx="4" fill="#3b5a73"/><circle cx="${f(w * 0.37)}" cy="${f(street + 2)}" r="9" fill="#333"/><circle cx="${f(w * 0.57)}" cy="${f(street + 2)}" r="9" fill="#333"/>`;
  return svg(w, h, out);
}

function room(w: number, h: number, r: Rand): string {
  const floor = h * 0.72;
  const sofa = pick(r, ['#0a5c45', '#2f6aa3', '#b5341f']);
  return svg(
    w,
    h,
    `<rect width="${w}" height="${h}" fill="#efe6d8"/><rect y="${f(floor)}" width="${w}" height="${f(h - floor)}" fill="#c9a77c"/>
    <rect x="${f(w * 0.08)}" y="${f(h * 0.12)}" width="${f(w * 0.3)}" height="${f(h * 0.4)}" fill="#8fc4ea" stroke="#fff" stroke-width="10"/><line x1="${f(w * 0.23)}" y1="${f(h * 0.12)}" x2="${f(w * 0.23)}" y2="${f(h * 0.52)}" stroke="#fff" stroke-width="6"/><line x1="${f(w * 0.08)}" y1="${f(h * 0.32)}" x2="${f(w * 0.38)}" y2="${f(h * 0.32)}" stroke="#fff" stroke-width="6"/>
    <rect x="${f(w * 0.04)}" y="${f(h * 0.1)}" width="${f(w * 0.05)}" height="${f(h * 0.5)}" fill="#e5ab2e" opacity=".85"/>
    <rect x="${f(w * 0.45)}" y="${f(floor - h * 0.28)}" width="${f(w * 0.46)}" height="${f(h * 0.28)}" rx="18" fill="${sofa}"/><rect x="${f(w * 0.42)}" y="${f(floor - h * 0.14)}" width="${f(w * 0.52)}" height="${f(h * 0.14)}" rx="14" fill="${sofa}" opacity=".85"/>
    <rect x="${f(w * 0.5)}" y="${f(floor - h * 0.24)}" width="${f(w * 0.1)}" height="${f(h * 0.1)}" rx="8" fill="#e5ab2e"/><rect x="${f(w * 0.75)}" y="${f(floor - h * 0.24)}" width="${f(w * 0.1)}" height="${f(h * 0.1)}" rx="8" fill="#f4efe3"/>
    <rect x="${f(w * 0.12)}" y="${f(floor + h * 0.04)}" width="${f(w * 0.5)}" height="${f(h * 0.2)}" rx="14" fill="#b5341f" opacity=".75"/>
    <rect x="${f(w * 0.94)}" y="${f(h * 0.2)}" width="6" height="${f(floor - h * 0.2)}" fill="#555"/><path d="M${f(w * 0.9)} ${f(h * 0.2)} L${f(w * 0.98)} ${f(h * 0.2)} L${f(w * 0.96)} ${f(h * 0.12)} L${f(w * 0.92)} ${f(h * 0.12)} Z" fill="#f5c95a"/>`,
  );
}

function classroom(w: number, h: number, r: Rand): string {
  let desks = '';
  const rowsN = 3;
  for (let i = 0; i < rowsN; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      const x = w * (0.1 + c * 0.3);
      const y = h * (0.55 + i * 0.14);
      desks += `<rect x="${f(x)}" y="${f(y)}" width="${f(w * 0.22)}" height="${f(h * 0.07)}" rx="4" fill="#a8743f"/><rect x="${f(x + w * 0.02)}" y="${f(y + h * 0.07)}" width="${f(w * 0.015)}" height="${f(h * 0.05)}" fill="#6e4325"/><rect x="${f(x + w * 0.185)}" y="${f(y + h * 0.07)}" width="${f(w * 0.015)}" height="${f(h * 0.05)}" fill="#6e4325"/><circle cx="${f(x + w * 0.11)}" cy="${f(y - h * 0.03)}" r="${f(Math.min(w, h) * 0.035)}" fill="${pick(r, ['#f1c9a5', '#d9a77a', '#b98457'])}"/>`;
    }
  }
  return svg(
    w,
    h,
    `<rect width="${w}" height="${h}" fill="#efe6d8"/><rect y="${f(h * 0.8)}" width="${w}" height="${f(h * 0.2)}" fill="#c9a77c"/>
    <rect x="${f(w * 0.08)}" y="${f(h * 0.08)}" width="${f(w * 0.84)}" height="${f(h * 0.38)}" rx="8" fill="#2f5d4e" stroke="#8a5a33" stroke-width="12"/>
    <circle cx="${f(w * 0.25)}" cy="${f(h * 0.27)}" r="${f(h * 0.07)}" fill="none" stroke="#f4efe3" stroke-width="4" opacity=".85"/><path d="M${f(w * 0.4)} ${f(h * 0.33)} L${f(w * 0.46)} ${f(h * 0.2)} L${f(w * 0.52)} ${f(h * 0.33)} Z" fill="none" stroke="#f4efe3" stroke-width="4" opacity=".85"/>
    <path d="M${f(w * 0.6)} ${f(h * 0.22)} h${f(w * 0.25)} M${f(w * 0.6)} ${f(h * 0.3)} h${f(w * 0.2)} M${f(w * 0.6)} ${f(h * 0.38)} h${f(w * 0.28)}" stroke="#f4efe3" stroke-width="4" stroke-linecap="round" opacity=".7"/>${desks}`,
  );
}

function bunting(w: number, h: number, r: Rand): string {
  const colors = ['#0a5c45', '#d13c28', '#f4efe3', '#e5ab2e'];
  let out = `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d6b57"/><stop offset="1" stop-color="#e7f3ee"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#sky)"/>`;
  for (let line = 0; line < 3; line += 1) {
    const y0 = h * (0.12 + line * 0.24);
    const sag = h * 0.1;
    const n = 9;
    out += `<path d="M0 ${f(y0)} Q${f(w / 2)} ${f(y0 + sag * 2)} ${w} ${f(y0)}" fill="none" stroke="#3b2a1a" stroke-width="3"/>`;
    for (let i = 0; i < n; i += 1) {
      const t = (i + 0.5) / n;
      const x = w * t;
      const y = y0 + 2 * sag * t * (1 - t) * 2;
      const fw = (w / n) * 0.8;
      out += `<path d="M${f(x - fw / 2)} ${f(y)} L${f(x + fw / 2)} ${f(y)} L${f(x)} ${f(y + fw * 1.1)} Z" fill="${colors[(i + line) % colors.length]}"/>`;
    }
  }
  const cx = w * (0.3 + r() * 0.4);
  out += `<circle cx="${f(cx)}" cy="${f(h * 0.88)}" r="${f(Math.min(w, h) * 0.07)}" fill="#d13c28"/><rect x="${f(cx - Math.min(w, h) * 0.13)}" y="${f(h * 0.8)}" width="${f(Math.min(w, h) * 0.26)}" height="${f(h * 0.16)}" fill="none" stroke="#0a5c45" stroke-width="0"/>`;
  for (let i = 0; i < 40; i += 1) out += `<circle cx="${f(r() * w)}" cy="${f(h * 0.5 + r() * h * 0.5)}" r="${f(3 + r() * 5)}" fill="${pick(r, colors)}" opacity=".8"/>`;
  return svg(w, h, out);
}

const DRAW: Record<Scene, (w: number, h: number, r: Rand) => string> = { sunset, azulejo, shapla, books, dinner, pitch, hills, coast, rooftops, room, classroom, bunting };

/** One demo picture as a PNG. The upload route turns it into the same small WebP that every real picture becomes. */
export async function demoPicture(scene: Scene, width: number, height: number, seed = 1): Promise<Buffer> {
  const drawing = DRAW[scene](width, height, rng(seed * 7919 + SCENES.indexOf(scene) * 104729));
  return sharp(Buffer.from(drawing)).png().toBuffer();
}
