// Pre-rasterize the local art and Inter glyphs once. A post-build listing
// needs no native dependency, remote font, or SVG parser in the Worker.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { Resvg } from '@resvg/resvg-js';
import { parse } from '@shuding/opentype.js';
import { mark, starPath } from './listingCard.mjs';

const require = createRequire(import.meta.url);
const gifenc = require('gifenc');
const bg = '#050f30';

export function cardSprites() {
  const index = {};
  const chunks = [];
  let offset = 0;
  function add(key, svg, advance) {
    const { width, height, pixels } = new Resvg(svg, { background: bg, font: { loadSystemFonts: false } }).render();
    index[key] = { offset, width, height, advance };
    chunks.push(pixels);
    offset += width * height;
  }
  add('mark', Buffer.from(mark, 'base64'));
  add('star', `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 24 24"><path fill="#ffd17a" d="${starPath}"/></svg>`);
  const latin = Array.from({ length: 224 }, (_, i) => String.fromCharCode(i + 32)).join('') + '…–—’';
  function font(key, weight, size, color, chars, spacing = 0) {
    const file = require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`);
    const face = parse(Uint8Array.from(readFileSync(file)).buffer);
    for (const char of new Set(chars)) {
      if (!face.charToGlyphIndex(char)) continue;
      const width = Math.ceil(face.getAdvanceWidth(char, size));
      const d = face.getPath(char, 0, size, size).toPathData(2);
      add(key + char, `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${Math.ceil(size * 1.25)}"><path fill="${color}" d="${d}"/></svg>`, width + spacing);
    }
  }
  font('label', 700, 30, '#97b8ff', 'MIYOMI / APP EXTENSION GUIDE', 4);
  font('title', 800, 76, '#fff', latin);
  font('detail', 500, 34, '#c4d3f5', latin);
  font('score', 700, 43, '#fff', '0123456789. /');
  // Keep the background at palette index zero. Each glyph needs one byte per pixel.
  const rgba = Uint8Array.from(Buffer.concat(chunks));
  const palette = gifenc.quantize(rgba, 256);
  const navy = gifenc.nearestColorIndex(palette, [5, 15, 48]);
  palette[navy] = palette[0];
  palette[0] = [5, 15, 48];
  const indexed = gifenc.applyPalette(rgba, palette);
  // Ordered dithering keeps the layered mark smooth at 8 bits per pixel.
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let i = 0; i < chunks[0].length / 4; i++) {
    const x = i % index.mark.width, y = Math.floor(i / index.mark.width);
    const bias = (bayer[(y % 4) * 4 + x % 4] - 7.5) * 0.5;
    const [r, g, b] = rgba.subarray(i * 4, i * 4 + 3);
    indexed[i] = gifenc.nearestColorIndex(palette, [r + bias, g + bias, b + bias]);
  }
  return gzipSync(Buffer.concat([Buffer.from(JSON.stringify({ index, palette: palette.flat() }) + '\n'), indexed]));
}
