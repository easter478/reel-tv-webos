// Writes a PNG of a QR code (pure Node, zlib) for checking with qr-check.swift
const QR = require('../../app/js/qr.js'), zlib = require('zlib'), fs = require('fs');
const text = process.argv[2], out = process.argv[3], s = 8;
const m = QR.matrix(text), n = m.length, q = 4, W = (n + q * 2) * s;
const raw = Buffer.alloc((W + 1) * W);
for (let y = 0; y < W; y++) { raw[y * (W + 1)] = 0; for (let x = 0; x < W; x++) {
  const mx = Math.floor(x / s) - q, my = Math.floor(y / s) - q;
  const dark = mx >= 0 && my >= 0 && mx < n && my < n && m[my][mx];
  raw[y * (W + 1) + 1 + x] = dark ? 0 : 255; } }
const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(W, 4); ih[8] = 8; ih[9] = 0;
fs.writeFileSync(out, Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
