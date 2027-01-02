/** Single source for product identity, colors and popup tokens. */

export const PRODUCT_NAME = 'LootClaimer';
export const PRODUCT_TAGLINE = 'Never miss a free game again.';
export const PRODUCT_VERSION = '1.6.2';

export const BRAND_COLORS = {
  accent: '#3b82f6',
  accentDark: '#6b9bff',
  reward: '#f5b82e',
  rewardInk: '#b86e00',
  navy: '#0b1020',
  ink: '#131a2e',
  paper: '#f4f6fb',
} as const;

/** Light and dark tokens. Keep entrypoints/popup/style.css in sync (tests/unit/brand.test.ts checks it). */
export const LIGHT_TOKENS = {
  bg: '#f4f6fb',
  surface: '#ffffff',
  'surface-2': '#eef2fa',
  border: '#d8dfee',
  text: '#131a2e',
  muted: '#56617e',
  primary: '#2358d8',
  'primary-2': '#1d47b8',
  'primary-text': '#ffffff',
  accent: '#2358d8',
  'accent-soft': '#e6eeff',
  gold: '#8a5200',
  'gold-soft': '#fff3d6',
  success: '#0f6b3f',
  'success-soft': '#e1f5ea',
  warning: '#9a5b00',
  'warning-soft': '#fff1d6',
  danger: '#c0392b',
  'danger-soft': '#fde8e6',
  focus: '#1d4ed8',
  'on-soft': '#2456d6',
  'radius-card': '20px',
  'radius-btn': '13px',
} as const;

export const DARK_TOKENS = {
  bg: '#0b1020',
  surface: '#121a33',
  'surface-2': '#1a2442',
  border: 'rgba(255,255,255,.08)',
  text: '#e8ecf8',
  muted: '#9aa6c7',
  primary: '#3b82f6',
  'primary-2': '#2f6bff',
  'primary-text': '#ffffff',
  accent: '#3b82f6',
  'accent-soft': '#1c2a4f',
  gold: '#f5b82e',
  'gold-soft': '#33270f',
  success: '#34d399',
  'success-soft': '#123227',
  warning: '#fbbf24',
  'warning-soft': '#3a2c12',
  danger: '#f87171',
  'danger-soft': '#3d1c18',
  focus: '#9db8ff',
  'on-soft': '#9db8ff',
  'radius-card': '20px',
  'radius-btn': '13px',
} as const;
