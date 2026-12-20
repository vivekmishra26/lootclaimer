// Rasterizes assets/brand/logo.svg into public/icon/{16,32,48,96,128}.png.
// Idempotent: same inputs produce byte-identical PNGs.
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(resolve(root, 'assets/brand/logo.svg'), 'utf8');
const outDir = resolve(root, 'public/icon');
mkdirSync(outDir, { recursive: true });

export const ICON_SIZES = [16, 32, 48, 96, 128];

for (const size of ICON_SIZES) {
  const resvg = new Resvg(source, {
    fitTo: { mode: 'width', value: size },
    shapeRendering: 2,
    textRendering: 2,
    imageRendering: 0,
    font: { loadSystemFonts: false },
  });
  const png = resvg.render().asPng();
  const file = resolve(outDir, `${size}.png`);
  writeFileSync(file, png);
  console.log(`wrote public/icon/${size}.png (${png.length} bytes)`);
}
