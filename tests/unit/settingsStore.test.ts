import { describe, expect, it } from 'vitest';
import type { KeyValueStorage } from '../../src/core/cache';
import { SettingsStore, SETTINGS_STORAGE_KEY } from '../../src/core/settingsStore';
import { DEFAULT_SETTINGS } from '../../src/types/settings';

function createMemoryStorage(): KeyValueStorage {
  const map = new Map<string, unknown>();
  return {
    async get(key) {
      return map.get(key);
    },
    async set(key, value) {
      map.set(key, structuredClone(value));
    },
    async remove(key) {
      map.delete(key);
    },
  };
}

describe('SettingsStore', () => {
  it('returns default settings when storage is empty', async () => {
    const store = new SettingsStore(createMemoryStorage());
    expect(await store.get()).toEqual(DEFAULT_SETTINGS);
  });

  it('persists partial nested updates without clobbering sibling keys', async () => {
    const store = new SettingsStore(createMemoryStorage());
    const updated = await store.update({
      activations: {
        keyboard: false,
        contextMenu: true,
        selectionIcon: false,
      },
      presentationMode: 'sidebar',
      dictionarySource: 'offline-only',
    });

    expect(updated.activations).toEqual({
      keyboard: false,
      contextMenu: true,
      selectionIcon: false,
    });
    expect(updated.presentationMode).toBe('sidebar');
    expect(updated.dictionarySource).toBe('offline-only');
    expect(updated.display).toEqual(DEFAULT_SETTINGS.display);

    const reloaded = await store.get();
    expect(reloaded).toEqual(updated);
  });

  it('recovers gracefully from corrupted storage values', async () => {
    const storage = createMemoryStorage();
    await storage.set(SETTINGS_STORAGE_KEY, {
      enabled: 'not-a-boolean',
      presentationMode: 'hologram',
      display: { maxDefinitionsPerPos: -5, theme: 'neon' },
    });
    const store = new SettingsStore(storage);
    expect(await store.get()).toEqual(DEFAULT_SETTINGS);
  });

  it('migrates legacy unversioned stored settings without resetting valid user preferences', async () => {
    const storage = createMemoryStorage();
    await storage.set(SETTINGS_STORAGE_KEY, {
      enableSelectionIcon: false,
      theme: 'dark',
      dictionarySource: 'offline-only',
    });
    const store = new SettingsStore(storage);
    const loaded = await store.get();
    expect(loaded.schemaVersion).toBe(1);
    expect(loaded.activations.selectionIcon).toBe(false);
    expect(loaded.activations.keyboard).toBe(true);
    expect(loaded.display.theme).toBe('dark');
    expect(loaded.dictionarySource).toBe('offline-only');
  });

  it('resets back to default settings cleanly', async () => {
    const store = new SettingsStore(createMemoryStorage());
    await store.update({ enabled: false, presentationMode: 'popup' });
    const reset = await store.reset();
    expect(reset).toEqual(DEFAULT_SETTINGS);
    expect(await store.get()).toEqual(DEFAULT_SETTINGS);
  });
});
