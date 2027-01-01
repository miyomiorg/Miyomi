// Only used on a static PNG miss. All pixels come from the local build,
// including the lettering. Listing text never becomes markup or a URL.
type Glyph = { offset: number; width: number; height: number; advance: number };
type Sheet = { pixels: Uint8Array; index: Record<string, Glyph>; palette: Uint8Array };
export type Card = { label: 'APP' | 'EXTENSION' | 'GUIDE'; name: string; tags: string[]; score?: [number | null, number] };

let sheet: Sheet | undefined;
async function readSheet(assets: Fetcher, origin: string) {
  if (sheet) return sheet;
  const response = await assets.fetch(new URL('/og/card-sprites.bin', origin));
  if (!response.ok || !response.body || response.headers.get('Content-Type')?.includes('text/html')) {
    throw new Error('Missing share artwork');
  }
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  const end = data.indexOf(10);
  const { index, palette } = JSON.parse(new TextDecoder().decode(data.subarray(0, end)));
  sheet = { index, palette: new Uint8Array(palette), pixels: data.subarray(end + 1) };
  return sheet;
}

const width = 1200, height = 630, stride = width + 1;
export async function renderShareCard(assets: Fetcher, origin: string, card: Card) {
  const { pixels, index, palette } = await readSheet(assets, origin);
  // Indexed PNG scanlines with filter byte 0. Palette entry 0 is the navy background.
  const rows = new Uint8Array(stride * height);
  function draw(key: string, x: number, y: number) {
    const glyph = index[key];
    for (let i = 0; i < glyph.height; i++) {
      const start = glyph.offset + i * glyph.width;
      rows.set(pixels.subarray(start, start + glyph.width), (y + i) * stride + 1 + x);
    }
  }
  function text(font: string, value: string, x: number, y: number) {
    for (const char of value) {
      const key = font + char;
      draw(key, x, y);
      x += index[key].advance;
    }
    return x;
  }
  function lines(font: string, value: string, limit: number) {
    const result: string[] = [];
    let remaining = Array.from(value.slice(0, 256).replace(/\s+/g, ' ').trim())
      .map(char => index[font + char] ? char : '?').join('');
    while (remaining && result.length < limit) {
      let length = 0, i = 0;
      while (i < remaining.length && (length += index[font + remaining[i]].advance) <= 643) i++;
      if (i === remaining.length) { result.push(remaining); break; }
      if (result.length === limit - 1) {
        result.push(remaining.slice(0, Math.max(0, i - 4)).trimEnd() + '...');
        break;
      }
      const split = remaining.lastIndexOf(' ', i);
      if (split > 0) i = split;
      result.push(remaining.slice(0, i));
      remaining = remaining.slice(i).trimStart();
    }
    return result;
  }
  const title = lines('title', card.name, 3);
  const tags = card.tags.map(value => String(value ?? '').trim()).filter(Boolean);
  const detail = lines('detail', [...new Set(tags)].slice(0, 3).join(' · '), 2);
  const [average, count] = card.score || [null, 0];
  const rated = average && count > 0;
  const detailHeight = detail.length ? 20 + detail.length * 44 : 0;
  const blockHeight = 65 + title.length * 87 + detailHeight + (rated ? 90 : 0);
  let y = Math.floor((height - blockHeight) / 2);
  draw('mark', 736, 88);
  text('label', 'MIYOMI / ' + card.label, 68, y);
  y += 65;
  for (const line of title) { text('title', line, 68, y); y += 87; }
  if (detail.length) y += 20;
  for (const line of detail) { text('detail', line, 68, y); y += 44; }
  if (rated) {
    draw('star', 68, y + 40);
    const end = text('score', average.toFixed(1) + ' / 5', 126, y + 34);
    text('detail', count + (count === 1 ? ' rating' : ' ratings'), end + 26, y + 40);
  }
  const stream = new Response(rows).body!.pipeThrough(new CompressionStream('deflate'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 3], 8);
  return new Response(new Blob([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('PLTE', palette), chunk('IDAT', compressed), chunk('IEND', new Uint8Array()),
  ]), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' } });
}

// PNG chunks use a big-endian length and CRC32 over type + data.
function chunk(type: string, data: Uint8Array) {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  let crc = -1;
  for (const byte of bytes.subarray(4, -4)) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  view.setUint32(bytes.length - 4, ~crc);
  return bytes;
}
