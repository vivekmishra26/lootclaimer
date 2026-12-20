import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { LIGHT_TOKENS, DARK_TOKENS, BRAND_COLORS, PRODUCT_NAME, PRODUCT_TAGLINE, PRODUCT_VERSION } from '@/config/brand';

function pngSize(file: string): { width: number; height: number } {
  const buf = readFileSync(file);
  expect(buf.subarray(1, 4).toString('ascii'), `${file} signature`).toBe('PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const root = process.cwd();

describe('brand assets', () => {
  it('product facts are present', () => {
    expect(PRODUCT_NAME).toBe('LootClaimer');
    expect(PRODUCT_TAGLINE).toBe('Never miss a free game again.');
    expect(PRODUCT_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(BRAND_COLORS.accent).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('icon PNGs exist at the exact manifest sizes', () => {
    const sizes = [16, 32, 48, 96, 128];
    for (const size of sizes) {
      const file = join(root, 'public/icon', `${size}.png`);
      expect(existsSync(file), file).toBe(true);
      expect(pngSize(file), file).toEqual({ width: size, height: size });
    }
    readdirSync(join(root, 'public/icon')).forEach((name) => {
      expect(name).toMatch(/^(16|32|48|96|128)\.png$/);
    });
  });

  it('banner and social preview have the exact dimensions', () => {
    expect(pngSize(join(root, 'assets/brand/banner.png'))).toEqual({ width: 1600, height: 480 });
    expect(pngSize(join(root, 'assets/brand/social-preview.png'))).toEqual({ width: 1280, height: 640 });
  });

  it('SVG sources exist and are well-formed enough to render', () => {
    for (const name of ['logo.svg', 'logo-mono.svg', 'wordmark.svg', 'banner.svg', 'social-preview.svg']) {
      const text = readFileSync(join(root, 'assets/brand', name), 'utf8');
      expect(text, name).toContain('<svg');
      expect(text, name).toContain('</svg>');
      expect(text, name).not.toMatch(/<image\b/i);
    }
  });

  it('no store brand names or remote URLs appear in brand art', () => {
    const files = readdirSync(join(root, 'assets/brand')).filter((f) => /\.(svg|md)$/.test(f));
    for (const name of files) {
      const text = readFileSync(join(root, 'assets/brand', name), 'utf8');
      expect(text, name).not.toMatch(/\b(epic games|steam|gog\.com|indiegala|prime gaming|amazon|itch\.io)\b/i);
      expect(text, name).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
    }
  });
});

function cssTokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of block.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    out[match[1]!] = match[2]!.trim();
  }
  return out;
}

describe('popup CSS tokens match config/brand.ts', () => {
  const css = readFileSync(join(root, 'entrypoints/popup/style.css'), 'utf8');
  const lightMatch = css.match(/:root\s*\{([^}]*)\}/);
  const darkMatch = css.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]*)\}/);

  it('light tokens match', () => {
    expect(lightMatch).toBeTruthy();
    const tokens = cssTokens(lightMatch![1]!);
    for (const [name, value] of Object.entries(LIGHT_TOKENS)) {
      expect(tokens[name]?.toLowerCase(), name).toBe(value.toLowerCase());
    }
  });

  it('dark tokens match', () => {
    expect(darkMatch).toBeTruthy();
    const tokens = cssTokens(darkMatch![1]!);
    for (const [name, value] of Object.entries(DARK_TOKENS)) {
      expect(tokens[name]?.toLowerCase(), name).toBe(value.toLowerCase());
    }
  });
});
