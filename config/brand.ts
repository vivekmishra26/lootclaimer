/** Single source for product identity, colors and popup tokens. */

export const PRODUCT_NAME = 'LootClaimer';
export const PRODUCT_TAGLINE = 'Never miss a free game again.';
export const PRODUCT_VERSION = '1.1.1';

export const BRAND_COLORS = {
  accent: '#2f6df6',
  accentDark: '#6b9bff',
  reward: '#ffc53d',
  rewardInk: '#b86e00',
  navy: '#0f172a',
  ink: '#16181d',
  paper: '#f5f6f8',
} as const;

/** Light and dark tokens. Keep entrypoints/popup/style.css in sync (tests/unit/brand.test.ts checks it). */
export const LIGHT_TOKENS = {
  bg: '#f5f6f8',
  surface: '#ffffff',
  'surface-2': '#eef0f4',
  text: '#16181d',
  muted: '#5b6270',
  border: '#d9dde5',
  accent: '#2f6df6',
  'accent-text': '#ffffff',
  'accent-soft': '#e6eeff',
  'accent-2': '#b86e00',
  'accent-2-soft': '#fff1d6',
  ok: '#1a7f4b',
  'ok-soft': '#e2f5ea',
  warn: '#9a5b00',
  'warn-soft': '#fff1d6',
  danger: '#b42318',
  'danger-soft': '#fde8e6',
  focus: '#1d4ed8',
  radius: '10px',
} as const;

export const DARK_TOKENS = {
  bg: '#14161a',
  surface: '#1d2026',
  'surface-2': '#272b33',
  text: '#eef1f5',
  muted: '#9aa3b2',
  border: '#343a45',
  accent: '#6b9bff',
  'accent-text': '#0d1117',
  'accent-soft': '#1f2a44',
  'accent-2': '#ffc53d',
  'accent-2-soft': '#3a2c12',
  ok: '#6fd39a',
  'ok-soft': '#173324',
  warn: '#f2b64d',
  'warn-soft': '#3a2c12',
  danger: '#ff8a7a',
  'danger-soft': '#3d1c18',
  focus: '#9dbaff',
} as const;
