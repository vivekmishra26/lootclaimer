import { describe, it, expect, beforeEach } from "vitest";
import { fakeBrowser } from "wxt/testing";
import {
  DEFAULT_SETTINGS,
  SCHEMA_VERSION,
  createDefaults,
  getValue,
  migrateState,
  readAll,
  runMigrations,
  setValue,
} from "@/core/storage";

describe("storage wrapper", () => {
  beforeEach(() => fakeBrowser.reset());

  it("returns defaults for missing keys", async () => {
    const settings = await getValue("settings");
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it("sets and gets a value", async () => {
    await setValue("totalClaimed", 4);
    expect(await getValue("totalClaimed")).toBe(4);
  });

  it("round-trips a nested value", async () => {
    const settings = { ...DEFAULT_SETTINGS, listOnly: true, claimHour: 7 };
    await setValue("settings", settings);
    expect((await getValue("settings")).claimHour).toBe(7);
    expect((await getValue("settings")).listOnly).toBe(true);
  });

  it("migrates an empty store to the current schema", async () => {
    const state = await runMigrations(1000);
    expect(state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(state.settings).toEqual(DEFAULT_SETTINGS);
    const raw = await readAll();
    expect(raw.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it("migrates legacy array claimed lists into timestamp maps", () => {
    const migrated = migrateState(
      { schemaVersion: 0, claimed: { epic: ["p/hades", "p/celeste"] } },
      5000,
    );
    expect(migrated.claimed.epic).toEqual({
      "p/hades": 5000,
      "p/celeste": 5000,
    });
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it("fills missing nested extras in partial settings", () => {
    const migrated = migrateState({
      settings: { claimHour: 3, extras: { epicSales: true } },
    });
    expect(migrated.settings.claimHour).toBe(3);
    expect(migrated.settings.frequency).toBe(DEFAULT_SETTINGS.frequency);
    expect(migrated.settings.extras.epicSales).toBe(true);
    expect(migrated.settings.extras.primeTargets.gog).toBe(true);
  });

  it("does not lose unknown stored keys it does not manage", async () => {
    await fakeBrowser.storage.local.set({ somethingElse: 42 });
    const state = await runMigrations();
    expect(state.schemaVersion).toBe(SCHEMA_VERSION);
    expect((await readAll()).somethingElse).toBe(42);
  });

  it("migrates a 1.0.0 (schema 1) state to schema 5 and keeps every field", () => {
    const v1 = {
      schemaVersion: 1,
      totalClaimed: 6,
      welcomeDismissed: true,
      settings: { claimHour: 8, frequency: "hourly" },
      claimed: { steam: { abc: 123 } },
      enabled: { steam: true },
      activityLog: [{ at: 1, level: "info", message: "old entry" }],
    };
    const migrated = migrateState(v1, 9000);
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(5);
    expect(migrated.supportPrompt).toEqual({
      snoozedUntil: null,
      dismissed: false,
      lastShownAt: null,
    });
    expect(migrated.totalClaimed).toBe(6);
    expect(migrated.welcomeDismissed).toBe(true);
    expect(migrated.settings.claimHour).toBe(8);
    expect(migrated.settings.frequency).toBe("hourly");
    expect(migrated.settings.skipMature).toBe(false);
    expect(migrated.claimed.steam).toEqual({ abc: 123 });
    expect(migrated.enabled.steam).toBe(true);
    expect(migrated.activityLog[0]!.message).toBe("old entry");
  });

  it("keeps existing support prompt state during migration", () => {
    const migrated = migrateState(
      {
        schemaVersion: 1,
        supportPrompt: { dismissed: true, snoozedUntil: 42, lastShownAt: 10 },
      },
      9000,
    );
    expect(migrated.supportPrompt).toEqual({
      dismissed: true,
      snoozedUntil: 42,
      lastShownAt: 10,
    });
  });

  it("createDefaults returns independent copies", () => {
    const a = createDefaults();
    const b = createDefaults();
    a.settings.extras.primeTargets.gog = false;
    expect(b.settings.extras.primeTargets.gog).toBe(true);
  });
});

it("serializes overlapping store writes and repairs partial saved schedules", async () => {
  fakeBrowser.reset();
  const { updateValue } = await import("@/core/storage");
  await Promise.all(
    ["epic", "steam", "gog"].map((id) =>
      updateValue("enabled", (current) => ({ ...current, [id]: true })),
    ),
  );
  expect(await getValue("enabled")).toMatchObject({
    epic: true,
    steam: true,
    gog: true,
  });
  await fakeBrowser.storage.local.set({
    settings: { frequency: "invalid", claimHour: 33, theme: "dark" },
  });
  expect(await getValue("settings")).toMatchObject({
    frequency: DEFAULT_SETTINGS.frequency,
    claimHour: DEFAULT_SETTINGS.claimHour,
    theme: "dark",
  });
});

it("removes old Prime claim links without losing saved keys", () => {
  const state = migrateState({
    schemaVersion: 4,
    games: {
      primegaming: {
        current: [
          {
            key: "one",
            extra: {
              externalClaimLink: "https://example.org/path?code=private",
              externalStore: "gog",
            },
          },
        ],
        upcoming: [],
      },
    },
    pendingRedemptions: [{ code: "saved" }],
  });
  expect(JSON.stringify(state.games)).not.toContain("private");
  expect(state.games.primegaming?.current[0]?.extra?.externalStore).toBe("gog");
  expect(state.pendingRedemptions[0]?.code).toBe("saved");
});

it("defaults gog auto-claim, microsoft, and legacyGames off on new installs while preserving saved prefs", () => {
  const fresh = createDefaults();
  expect(fresh.settings.storeAutoClaim.gog).toBe(false);
  expect(fresh.settings.extras.primeTargets.microsoft).toBe(false);
  expect(fresh.settings.extras.primeTargets.legacyGames).toBe(false);
  const existing = migrateState({
    schemaVersion: 5,
    settings: {
      storeAutoClaim: { gog: true },
      extras: { primeTargets: { microsoft: true, legacyGames: true } },
    },
  });
  expect(existing.settings.storeAutoClaim.gog).toBe(true);
  expect(existing.settings.extras.primeTargets.microsoft).toBe(true);
  expect(existing.settings.extras.primeTargets.legacyGames).toBe(true);
});
