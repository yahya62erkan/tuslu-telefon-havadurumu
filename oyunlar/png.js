// Küçük PNG çizici (Node zlib ile). Oyun tahtasını tek resim olarak üretir,
// böylece en basit telefon tarayıcısında bile renkli görünür.
const zlib = require("zlib");

let CRCT;
function crcTable() {
  if (CRCT) return CRCT;
  CRCT = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); CRCT[n] = c >>> 0; }
  return CRCT;
}
function crc32(buf) { const t = crcTable(); let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function png(width, height, rgb) {
  const stride = 1 + width * 3, raw = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) { raw[y * stride] = 0; rgb.copy(raw, y * stride + 1, y * width * 3, (y + 1) * width * 3); }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([SIG, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}
function hexRgb(h) { h = h.replace("#", ""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }

// indices: cols*rows uzunluğunda palet-indeksleri; palette: hex renk dizisi
function board(indices, cols, rows, cell, palette, gapHex) {
  const W = cols * cell, Hh = rows * cell;
  const rgb = Buffer.alloc(W * Hh * 3);
  const pal = palette.map(hexRgb), gap = hexRgb(gapHex || "#000000");
  for (let py = 0; py < Hh; py++) for (let px = 0; px < W; px++) {
    const cx = (px / cell) | 0, cy = (py / cell) | 0;
    let col;
    if (px % cell === 0 || py % cell === 0) col = gap;
    else { const idx = indices[cy * cols + cx] || 0; col = pal[idx] || pal[0]; }
    const o = (py * W + px) * 3; rgb[o] = col[0]; rgb[o + 1] = col[1]; rgb[o + 2] = col[2];
  }
  return png(W, Hh, rgb);
}
// Serbest çizim (araba yarışı için): boş tuval + dikdörtgen doldurma
function raw(w, h) { return { w: w, h: h, b: Buffer.alloc(w * h * 3) }; }
function fill(im, x, y, w, h, c) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  for (var yy = y; yy < y + h; yy++) { if (yy < 0 || yy >= im.h) continue; for (var xx = x; xx < x + w; xx++) { if (xx < 0 || xx >= im.w) continue; var o = (yy * im.w + xx) * 3; im.b[o] = c[0]; im.b[o + 1] = c[1]; im.b[o + 2] = c[2]; } }
}
function daire(im, cx, cy, r, c) {
  cx = Math.round(cx); cy = Math.round(cy); r = Math.round(r);
  for (var y = -r; y <= r; y++) { var dx = Math.floor(Math.sqrt(Math.max(0, r * r - y * y))); fill(im, cx - dx, cy + y, 2 * dx + 1, 1, c); }
}
function toPng(im) { return png(im.w, im.h, im.b); }
module.exports = { board: board, raw: raw, fill: fill, daire: daire, toPng: toPng };
