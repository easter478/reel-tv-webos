// Draws the Reel TV logo (rose rounded square + white play triangle) as PNGs. Pure Node.
// usage: node tools/make-icons.js
const zlib = require('zlib'), fs = require('fs'), path = require('path');
const out = path.join(__dirname, '..', 'app');

function png(W, H, px) {
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) { raw[y * (W * 4 + 1)] = 0; px.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4); }
  const tbl = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tbl[n] = c >>> 0; }
  const crc = b => { let c = 0xffffffff; for (const x of b) c = tbl[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function draw(S, opts) {
  opts = opts || {};
  const SS = 4, px = Buffer.alloc(S * S * 4), r = S * 0.22, pad = opts.pad || 0;
  const inRound = (x, y) => {
    const a = pad, b = S - pad;
    if (x < a || y < a || x > b || y > b) return false;
    const cx = Math.min(Math.max(x, a + r), b - r), cy = Math.min(Math.max(y, a + r), b - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  // play triangle, slightly right of centre
  const c = S / 2, t = (S - 2 * pad) * 0.24, ax = c - t * 0.75, bx = c + t * 1.05;
  const inTri = (x, y) => x >= ax && x <= bx && Math.abs(y - c) <= (bx - x) / (bx - ax) * t * 1.05;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let bg = 0, fg = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const X = x + (sx + .5) / SS, Y = y + (sy + .5) / SS;
      if (inRound(X, Y)) { bg++; if (inTri(X, Y)) fg++; }
    }
    const n = SS * SS, a = bg / n, f = bg ? fg / bg : 0;
    // gradient rose (#E11D48 -> #9F1239)
    const g = (x + y) / (2 * S);
    const R = 225 + (159 - 225) * g, G = 29 + (18 - 29) * g, B = 72 + (57 - 72) * g;
    const i = (y * S + x) * 4;
    px[i] = Math.round(R + (255 - R) * f); px[i + 1] = Math.round(G + (255 - G) * f); px[i + 2] = Math.round(B + (255 - B) * f); px[i + 3] = Math.round(a * 255);
  }
  return png(S, S, px);
}
fs.writeFileSync(path.join(out, 'icon.png'), draw(80));
fs.writeFileSync(path.join(out, 'largeIcon.png'), draw(130));
fs.writeFileSync(path.join(out, '..', 'logo-512.png'), draw(512));
console.log('icons written');
