import fs from 'fs';
import path from 'path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fonts = [400, 500, 700, 800].map(weight => ({
  name: 'Inter',
  data: fs.readFileSync(require.resolve('@fontsource/inter/files/inter-latin-' + weight + '-normal.woff')),
  weight, style: 'normal',
}));

export async function renderToPng(satoriObj, outputPath) {
  const svg = await satori(satoriObj, { width: 1200, height: 630, fonts });

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1200 },
  });

  const pngData = resvg.render();
  const pngBuffer = pngData.asPng();

  // Ensure directory exists
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(outputPath, pngBuffer);
}
