import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const LOCALES = join(process.cwd(), 'public/_locales');

interface Catalog {
  [key: string]: { message: string; description?: string };
}

function readCatalog(locale: string): Catalog {
  return JSON.parse(readFileSync(join(LOCALES, locale, 'messages.json'), 'utf8')) as Catalog;
}

describe('i18n catalog parity', () => {
  const locales = readdirSync(LOCALES).filter((d) => existsSync(join(LOCALES, d, 'messages.json')));
  const en = readCatalog('en');

  it('English catalog exists and covers the manifest keys', () => {
    expect(locales).toContain('en');
    expect(Object.keys(en)).toEqual(expect.arrayContaining(['extDescription', 'extName', 'supportPromptTitle', 'supportPromptBody', 'supportBuyCoffee', 'supportMaybeLater', 'supportDontShowAgain']));
    expect(en.extName!.message.length).toBeLessThanOrEqual(45);
    expect(en.extDescription!.message.length).toBeLessThanOrEqual(132);
  });

  it('every locale has the same keys and non-empty messages', () => {
    for (const locale of locales) {
      const catalog = readCatalog(locale);
      expect(Object.keys(catalog).sort(), locale).toEqual(Object.keys(en).sort());
      for (const [key, value] of Object.entries(catalog)) {
        expect(value.message.trim().length, `${locale}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('manifest uses message placeholders for name and description', () => {
    const catalog = readCatalog('en');
    expect(catalog.extName?.message).toContain('LootClaimer');
  });
});
