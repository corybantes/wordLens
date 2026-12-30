import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.join(process.cwd(), 'public', 'icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Write crisp scalable SVG icon
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2563EB"/>
      <stop offset="100%" stop-color="#1D4ED8"/>
    </linearGradient>
  </defs>
  <rect x="6" y="6" width="116" height="116" rx="26" fill="url(#bg)"/>
  <circle cx="56" cy="56" r="26" fill="none" stroke="#FFFFFF" stroke-width="10"/>
  <line x1="75" y1="75" x2="98" y2="98" stroke="#FFFFFF" stroke-width="11" stroke-linecap="round"/>
  <path d="M43 50 L49 65 L56 52 L63 65 L69 50" fill="none" stroke="#FFFFFF" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;
fs.writeFileSync(path.join(OUT_DIR, 'icon.svg'), svg, 'utf8');

// Pure-Node PNG generator (RGBA) for 16, 32, 48, 128 icons without native canvas dependencies
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = size / 128;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Sample center in 128x128 coordinate space
      const u = (x + 0.5) / scale;
      const v = (y + 0.5) / scale;

      // Rounded rect SDF: box [6..122], radius 26
      const bx = Math.abs(u - 64) - (58 - 26);
      const by = Math.abs(v - 64) - (58 - 26);
      const rectDist =
        Math.hypot(Math.max(bx, 0), Math.max(by, 0)) + Math.min(Math.max(bx, by), 0) - 26;

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      const aa = Math.max(0.8, 1.2 / scale);
      if (rectDist < aa) {
        const bgAlpha = Math.max(0, Math.min(1, (aa - rectDist) / (2 * aa)));
        const t = Math.max(0, Math.min(1, (u + v) / 256));
        r = Math.round(37 * (1 - t) + 29 * t);
        g = Math.round(99 * (1 - t) + 78 * t);
        b = Math.round(235 * (1 - t) + 216 * t);
        a = bgAlpha;

        // Magnifying glass ring: center (56, 56), radius 26, stroke 10
        const ringDist = Math.abs(Math.hypot(u - 56, v - 56) - 26) - 5.2;
        // Handle: (75,75) -> (98,98), stroke 11
        const handleDist = distToSegment(u, v, 75, 75, 98, 98) - 5.8;
        // Stylized W inside lens
        const w1 = distToSegment(u, v, 43, 50, 49, 65) - 3.0;
        const w2 = distToSegment(u, v, 49, 65, 56, 52) - 3.0;
        const w3 = distToSegment(u, v, 56, 52, 63, 65) - 3.0;
        const w4 = distToSegment(u, v, 63, 65, 69, 50) - 3.0;
        const fgDist = Math.min(ringDist, handleDist, w1, w2, w3, w4);

        if (fgDist < aa) {
          const fgAlpha = Math.max(0, Math.min(1, (aa - fgDist) / (2 * aa)));
          r = Math.round(r * (1 - fgAlpha) + 255 * fgAlpha);
          g = Math.round(g * (1 - fgAlpha) + 255 * fgAlpha);
          b = Math.round(b * (1 - fgAlpha) + 255 * fgAlpha);
        }
      }

      const idx = (y * size + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = Math.round(a * 255);
    }
  }
  return buf;
}

for (const size of [16, 32, 48, 128]) {
  const rgba = renderIconRgba(size);
  const png = encodePng(size, size, rgba);
  fs.writeFileSync(path.join(OUT_DIR, `icon-${size}.png`), png);
}

console.log('[icons:generate] Generated SVG and PNG icons (16, 32, 48, 128) in public/icons/');
