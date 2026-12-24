// 生成 PWA 所需的离线图标，无第三方依赖，输出 192/512/180 像素 PNG。
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'icons');
await mkdir(outDir, { recursive: true });

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length, 0);
  const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

function roundedRectContains(px, py, x, y, w, h, r) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return ((px - cx) ** 2 + (py - cy) ** 2) <= r ** 2;
}

function pixelAt(nx, ny) {
  const paper = [243, 243, 241, 255];
  const ink = [17, 17, 17, 255];
  if (!roundedRectContains(nx, ny, 0.16, 0.16, 0.68, 0.68, 0.105)) return paper;
  // 黑色监测面板内的三条信息线，构成无字母的新闻监测标识。
  if (roundedRectContains(nx, ny, 0.305, 0.33, 0.39, 0.06, 0.012)) return paper;
  if (roundedRectContains(nx, ny, 0.305, 0.47, 0.39, 0.06, 0.012)) return paper;
  if (roundedRectContains(nx, ny, 0.305, 0.61, 0.24, 0.06, 0.012)) return paper;
  if (roundedRectContains(nx, ny, 0.59, 0.61, 0.105, 0.06, 0.012)) return paper;
  return ink;
}

function makePng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const samples = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const channels = [0, 0, 0, 0];
      for (const [sx, sy] of samples) {
        const color = pixelAt((x + sx) / size, (y + sy) / size);
        for (let c = 0; c < 4; c += 1) channels[c] += color[c];
      }
      for (let c = 0; c < 4; c += 1) raw[rowStart + 1 + x * 4 + c] = Math.round(channels[c] / samples.length);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

for (const [size, name] of [[192, 'icon-192.png'], [512, 'icon-512.png'], [180, 'apple-touch-icon.png']]) {
  const buffer = makePng(size);
  await writeFile(path.join(outDir, name), buffer);
  console.log(`已生成 ${name}（${buffer.length} 字节）`);
}
