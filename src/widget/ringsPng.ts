// The three rings of Today (recovery, sleep, activity) drawn into a PNG for the one-cell widget. Glance, which draws Android
// widgets, has no arcs of its own (its ring ignores size and place), but it shows a picture from a file. Pure TypeScript, no
// canvas: every pixel is computed and the PNG is written uncompressed (zlib "stored" blocks), so the tests run it under node.

export type Ring = { share: number; color: string };

/** Same geometry as charts.tsx Rings: a 220 box, rings 12 wide with a gap of 4, the outer one first. */
const BOX = 220;
const WIDTH = 12;
const GAP = 4;

const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/** RGBA pixels, `size` × `size`, transparent where no ring is. */
export function drawRings(rings: readonly Ring[], size: number, track = '#1E2330'): Uint8Array {
  const px = new Uint8Array(size * size * 4);
  const k = size / BOX;
  const c = size / 2;
  const half = (WIDTH * k) / 2;
  const trackRgb = rgb(track);
  const parts = rings.map((ring, i) => {
    const r = (BOX / 2 - WIDTH / 2 - i * (WIDTH + GAP)) * k;
    const share = Math.max(0, Math.min(1, ring.share));
    const end = share * 2 * Math.PI;
    // the round ends of the arc: its start at the top and its end
    const caps = share > 0 ? [[c, c - r], [c + r * Math.sin(end), c - r * Math.cos(end)]] : [];
    return { r, share, end, caps, color: rgb(ring.color) };
  });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.hypot(dx, dy);
      let angle = Math.atan2(dx, -dy);
      if (angle < 0) angle += 2 * Math.PI;
      for (const p of parts) {
        const radial = Math.max(0, Math.min(1, half - Math.abs(d - p.r) + 0.5));
        let arc = p.share >= 1 || angle <= p.end ? radial : 0;
        for (const [cx, cy] of p.caps) arc = Math.max(arc, Math.max(0, Math.min(1, half - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + 0.5)));
        if (radial === 0 && arc === 0) continue;
        // the arc over its track; both share the ring's band, so the stronger cover wins at the edges
        const a = Math.max(radial, arc);
        const mix = a ? arc / a : 0;
        const o = (y * size + x) * 4;
        for (let ch = 0; ch < 3; ch++) px[o + ch] = Math.round(trackRgb[ch] * (1 - mix) + p.color[ch] * mix);
        px[o + 3] = Math.round(a * 255);
        break;
      }
    }
  }
  return px;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function chunk(type: string, data: Uint8Array): number[] {
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
  body.set(data, 4);
  return [...u32(data.length), ...body, ...u32(crc32(body))];
}

/** An RGBA image as PNG bytes, without compression (a widget picture of some 200 kB). */
export function encodePng(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const raw = new Uint8Array(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  const blocks = Math.ceil(raw.length / 65535) || 1;
  const z = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  z[0] = 0x78; z[1] = 0x01;
  let o = 2;
  for (let i = 0; i < blocks; i++) {
    const part = raw.subarray(i * 65535, Math.min(raw.length, (i + 1) * 65535));
    z[o++] = i === blocks - 1 ? 1 : 0;
    z[o++] = part.length & 255; z[o++] = part.length >>> 8;
    z[o++] = ~part.length & 255; z[o++] = (~part.length >>> 8) & 255;
    z.set(part, o);
    o += part.length;
  }
  let a = 1, b = 0;
  for (const v of raw) { a = (a + v) % 65521; b = (b + a) % 65521; }
  z.set(u32(((b << 16) | a) >>> 0), o);
  const ihdr = new Uint8Array([...u32(width), ...u32(height), 8, 6, 0, 0, 0]);
  return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...chunk('IHDR', ihdr), ...chunk('IDAT', z), ...chunk('IEND', new Uint8Array(0))]);
}
