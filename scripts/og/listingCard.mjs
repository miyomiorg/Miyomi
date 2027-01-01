// All art is local. Never let a catalogue entry instruct the renderer to fetch a URL.
export const mark = Buffer.from(`<svg width="396" height="454" viewBox="0 0 396 454" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="back" x2=".8" y2="1">
      <stop stop-color="#75cfff"/><stop offset=".25" stop-color="#2369ff"/><stop offset="1" stop-color="#163498"/>
    </linearGradient>
    <linearGradient id="middle" x2="1" y2=".8">
      <stop stop-color="#f1e5ff"/><stop offset=".32" stop-color="#aaa2ff"/><stop offset="1" stop-color="#504bcc"/>
    </linearGradient>
    <linearGradient id="face" x1="0" y1="0" x2=".7" y2="1">
      <stop stop-color="#b7d7ff"/><stop offset=".28" stop-color="#84a5ff"/><stop offset=".68" stop-color="#4c63d5"/><stop offset="1" stop-color="#87adff"/>
    </linearGradient>
  </defs>
  <g stroke-width="3">
    <rect x="12" y="51" width="263" height="351" rx="23" transform="skewY(-10)" fill="url(#back)" stroke="#64aeff"/>
    <rect x="64" y="86" width="263" height="351" rx="23" transform="skewY(-10)" fill="url(#middle)" stroke="#d3cbff"/>
    <g transform="translate(119 102) skewY(-10)">
      <rect x="0" y="6" width="263" height="351" rx="23" fill="#3548aa" stroke="#6f8fe7"/>
      <rect width="263" height="351" rx="23" fill="url(#face)" stroke="#c3dbff"/>
      <path fill="#fff" fill-rule="evenodd" d="M49 56H214V220H171V262Q171 270 180 270H202Q211 270 212 239L243 250Q240 304 207 304H168Q134 304 134 269V220H112Q107 284 37 308L15 277Q70 260 75 220H49Z M84 85V103H179V85Z M84 129V147H179V129Z M84 173V191H179V173Z"/>
    </g>
  </g>
</svg>`).toString('base64');

export const starPath = 'M12 1 15.5 8.2 23.5 9.4 17.7 15 19 23 12 19.2 5 23 6.3 15 .5 9.4 8.5 8.2Z';
const box = (style, ...children) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } });
const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const values = arr => Array.isArray(arr) ? arr.map(clean).filter(Boolean) : [];

export function listingCard(item, type, rating) {
  const title = clean(item.name);
  const tags = [...new Set([...values(item.content_types ?? item.types), ...values(item.platforms)])];
  const line = tags.slice(0, 3).join('   ·   ');
  const size = title.length <= 11 ? 94 : title.length <= 18 ? 76 : title.length <= 30 ? 64 : 51;
  const secondary = { fontSize: 34, color: '#c4d3f5', fontWeight: 500 };
  return box({ width: 1200, height: 630, backgroundColor: '#050f30', color: '#fff', fontFamily: 'Inter',
    alignItems: 'center', padding: '0 68px', justifyContent: 'space-between' },
    box({ width: 643, flexDirection: 'column' },
      box({ fontSize: 30, fontWeight: 700, color: '#97b8ff', letterSpacing: 4, marginBottom: 28 },
        'MIYOMI   /   ' + type.toUpperCase()),
      box({ fontSize: size, lineHeight: 1.07, letterSpacing: -2, fontWeight: 800,
        lineClamp: 3, overflow: 'hidden', wordBreak: 'break-word' }, title),
      line && box({ ...secondary, marginTop: 24, lineClamp: 2, overflow: 'hidden' }, line),
      rating && box({ alignItems: 'center', marginTop: 42 },
        { type: 'svg', props: { width: 44, height: 44, viewBox: '0 0 24 24',
          children: [{ type: 'path', props: { fill: '#ffd17a', d: starPath } }] } },
        box({ fontWeight: 700, fontSize: 43, marginLeft: 14 }, rating.average.toFixed(1) + ' / 5'),
        box({ ...secondary, marginLeft: 26 }, rating.count + (rating.count === 1 ? ' rating' : ' ratings')))),
    { type: 'img', props: { src: 'data:image/svg+xml;base64,' + mark, width: 396, height: 454 } });
}
