import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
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
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const bgR = 15, bgG = 118, bgB = 110; // #0F766E
  const r = maskable ? 0 : size * 0.22;
  const scale = maskable ? 0.72 : 1.0;
  const offset = (1 - scale) * 0.5;

  const toLocal = (v) => (v / size - offset) / scale; // maps icon box to 0..1

  const blendPixel = (idx, cr, cg, cb, alpha) => {
    const a = Math.max(0, Math.min(1, alpha));
    buf[idx] = Math.round(buf[idx] * (1 - a) + cr * a);
    buf[idx + 1] = Math.round(buf[idx + 1] * (1 - a) + cg * a);
    buf[idx + 2] = Math.round(buf[idx + 2] * (1 - a) + cb * a);
    buf[idx + 3] = 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Rounded square mask
      let inside = 1;
      if (r > 0) {
        const cx = x < r ? r : x > size - 1 - r ? size - 1 - r : x;
        const cy = y < r ? r : y > size - 1 - r ? size - 1 - r : y;
        const d = Math.hypot(x - cx, y - cy);
        inside = d <= r ? 1 : d >= r + 1.2 ? 0 : 1 - (d - r) / 1.2;
      }

      if (inside <= 0) {
        buf[idx + 3] = 0;
        continue;
      }

      // Subtle vertical teal gradient for polish
      const grad = (y / size) * 14;
      buf[idx] = Math.max(0, bgR - Math.round(grad * 0.35));
      buf[idx + 1] = Math.max(0, bgG - Math.round(grad * 0.9));
      buf[idx + 2] = Math.max(0, bgB - Math.round(grad * 0.75));
      buf[idx + 3] = Math.round(inside * 255);

      const u = toLocal(x + 0.5);
      const v = toLocal(y + 0.5);
      const stroke = 0.056;
      const aa = 0.008;

      const drawSeg = (x1, y1, x2, y2, w, cr, cg, cb) => {
        const d = distToSegment(u, v, x1, y1, x2, y2);
        if (d < w / 2 + aa) {
          blendPixel(idx, cr, cg, cb, 1 - Math.max(0, d - (w / 2 - aa)) / (2 * aa));
        }
      };

      const drawCircle = (cx, cy, rad, cr, cg, cb) => {
        const d = Math.hypot(u - cx, v - cy);
        if (d < rad + aa) {
          blendPixel(idx, cr, cg, cb, 1 - Math.max(0, d - (rad - aa)) / (2 * aa));
        }
      };

      // Cart handle + basket outline
      drawSeg(0.18, 0.25, 0.27, 0.25, stroke, 255, 255, 255);
      drawSeg(0.27, 0.25, 0.34, 0.62, stroke, 255, 255, 255);
      drawSeg(0.34, 0.62, 0.74, 0.62, stroke, 255, 255, 255);
      drawSeg(0.29, 0.33, 0.80, 0.33, stroke, 255, 255, 255);
      drawSeg(0.80, 0.33, 0.74, 0.62, stroke, 255, 255, 255);

      // Viewfinder corner ticks inside basket
      const tick = 0.036;
      drawSeg(0.41, 0.43, 0.48, 0.43, tick, 204, 251, 241);
      drawSeg(0.60, 0.43, 0.67, 0.43, tick, 204, 251, 241);
      drawSeg(0.41, 0.52, 0.48, 0.52, tick, 204, 251, 241);
      drawSeg(0.60, 0.52, 0.67, 0.52, tick, 204, 251, 241);

      // Laser scan bar
      drawSeg(0.39, 0.475, 0.69, 0.475, 0.034, 255, 255, 255);

      // Wheels
      drawCircle(0.39, 0.74, 0.056, 255, 255, 255);
      drawCircle(0.67, 0.74, 0.056, 255, 255, 255);
    }
  }

  return encodePng(size, size, buf);
}

const specs = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
];

for (const s of specs) {
  const png = renderIcon(s.size, s.maskable);
  writeFileSync(resolve(outDir, s.file), png);
  console.log(`Generated public/icons/${s.file} (${png.length} bytes)`);
}
