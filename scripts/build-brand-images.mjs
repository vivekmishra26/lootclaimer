// Builds README banner (1600x480) and social preview (1280x640) from inline SVG.
// Idempotent. No third-party logos or brand art.
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCT_NAME, PRODUCT_TAGLINE, BRAND_COLORS } from '../config/brand.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'assets/brand');
mkdirSync(outDir, { recursive: true });

const FONT = 'Inter, Arial, Helvetica, sans-serif';
const fontFiles = [
  resolve(root, 'node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'),
  resolve(root, 'node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'),
];

function mark(x, y, size) {
  const s = size / 128;
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <rect x="0" y="0" width="128" height="128" rx="28" fill="${BRAND_COLORS.accent}"/>
    <rect x="57" y="12" width="14" height="22" rx="4" fill="${BRAND_COLORS.reward}"/>
    <path d="M46 31 L82 31 L64 52 Z" fill="${BRAND_COLORS.reward}"/>
    <rect x="20" y="54" width="88" height="20" rx="7" fill="#ffffff"/>
    <rect x="27" y="78" width="74" height="34" rx="8" fill="#ffffff"/>
    <rect x="57" y="54" width="14" height="58" fill="${BRAND_COLORS.reward}"/>
  </g>`;
}

function bannerSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="480" viewBox="0 0 1600 480">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/>
      <stop offset="1" stop-color="#1b2a55"/>
    </linearGradient>
  </defs>
  <rect width="1600" height="480" fill="url(#bg)"/>
  <circle cx="1450" cy="70" r="150" fill="#2f6df6" opacity="0.18"/>
  <circle cx="120" cy="460" r="130" fill="#ffc53d" opacity="0.10"/>
  ${mark(120, 150, 180)}
  <text x="350" y="250" font-family="${FONT}" font-weight="700" font-size="104" fill="#ffffff">${PRODUCT_NAME}</text>
  <text x="354" y="322" font-family="${FONT}" font-weight="400" font-size="42" fill="#c7d2fe">${PRODUCT_TAGLINE}</text>
  <text x="354" y="388" font-family="${FONT}" font-weight="400" font-size="28" fill="#94a3b8">Chrome · Firefox · Open source</text>
</svg>`;
}

function socialSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="640" viewBox="0 0 1280 640">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/>
      <stop offset="1" stop-color="#1b2a55"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="640" fill="url(#bg)"/>
  <circle cx="1150" cy="90" r="170" fill="#2f6df6" opacity="0.18"/>
  <circle cx="120" cy="600" r="140" fill="#ffc53d" opacity="0.10"/>
  ${mark(110, 90, 150)}
  <text x="110" y="350" font-family="${FONT}" font-weight="700" font-size="104" fill="#ffffff">${PRODUCT_NAME}</text>
  <text x="114" y="420" font-family="${FONT}" font-weight="400" font-size="42" fill="#c7d2fe">${PRODUCT_TAGLINE}</text>
  <text x="114" y="560" font-family="${FONT}" font-weight="400" font-size="30" fill="#94a3b8">Chrome · Firefox · Open source</text>
</svg>`;
}

function render(name, svg, width) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: false, fontFiles, defaultFontFamily: 'Inter' },
  });
  const png = resvg.render().asPng();
  writeFileSync(resolve(outDir, name), png);
  console.log(`wrote assets/brand/${name} (${png.length} bytes)`);
}

writeFileSync(resolve(outDir, 'banner.svg'), bannerSvg());
writeFileSync(resolve(outDir, 'social-preview.svg'), socialSvg());
render('banner.png', bannerSvg(), 1600);
render('social-preview.png', socialSvg(), 1280);
