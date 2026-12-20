import { describe, it, expect, beforeEach } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import {
  DEFAULT_SETTINGS,
  SCHEMA_VERSION,
  createDefaults,
  getValue,
  migrateState,
  readAll,
  runMigrations,
  setValue,
} from '@/core/storage';

describe('storage wrapper', () => {
  beforeEach(() => fakeBrowser.reset());

  it('returns defaults for missing keys', async () => {
    const settings = await getValue('settings');
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('sets and gets a value', async () => {
    await setValue('totalClaimed', 4);
    expect(await getValue('totalClaimed')).toBe(4);
  });

  it('round-trips a nested value', async () => {
    const settings = { ...DEFAULT_SETTINGS, listOnly: true, claimHour: 7 };
    await setValue('settings', settings);
    expect((await getValue('settings')).claimHour).toBe(7);
    expect((await getValue('settings')).listOnly).toBe(true);
  });

  it('migrates an empty store to the current schema', async () => {
    const state = await runMigrations(1000);
    expect(state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(state.settings).toEqual(DEFAULT_SETTINGS);
    const raw = await readAll();
    expect(raw.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('migrates legacy array claimed lists into timestamp maps', () => {
    const migrated = migrateState({ schemaVersion: 0, claimed: { epic: ['p/hades', 'p/celeste'] } }, 5000);
    expect(migrated.claimed.epic).toEqual({ 'p/hades': 5000, 'p/celeste': 5000 });
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('fills missing nested extras in partial settings', () => {
    const migrated = migrateState({ settings: { claimHour: 3, extras: { epicSales: true } } });
    expect(migrated.settings.claimHour).toBe(3);
    expect(migrated.settings.frequency).toBe(DEFAULT_SETTINGS.frequency);
    expect(migrated.settings.extras.epicSales).toBe(true);
    expect(migrated.settings.extras.primeTargets.gog).toBe(true);
  });

  it('does not lose unknown stored keys it does not manage', async () => {
    await fakeBrowser.storage.local.set({ somethingElse: 42 });
    const state = await runMigrations();
    expect(state.schemaVersion).toBe(SCHEMA_VERSION);
    expect((await readAll()).somethingElse).toBe(42);
  });

  it('createDefaults returns independent copies', () => {
    const a = createDefaults();
    const b = createDefaults();
    a.settings.extras.primeTargets.gog = false;
    expect(b.settings.extras.primeTargets.gog).toBe(true);
  });
});
