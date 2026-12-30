import { describe, expect, it, vi } from 'vitest';
import { LookupCache, type KeyValueStorage } from '../../src/core/cache';
import { DictionaryService } from '../../src/core/dictionaryService';
import {
  DictionaryError,
  type DictionaryEntry,
  type DictionaryProvider,
} from '../../src/types/dictionary';
import { DEFAULT_SETTINGS, type UserSettings } from '../../src/types/settings';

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

function makeOnlineEntry(word: string): DictionaryEntry {
  return {
    word,
    query: word,
    phonetics: [],
    meanings: [
      {
        partOfSpeech: 'noun',
        definitions: [{ definition: `Online definition of ${word}`, synonyms: [] }],
      },
    ],
    source: {
      id: 'free-dictionary-api',
      name: 'Free Dictionary API',
      license: 'CC BY-SA 3.0',
      attribution: 'Free Dictionary API',
    },
    retrievedFrom: 'online',
    fetchedAt: Date.now(),
  };
}

function makeOfflineEntry(word: string): DictionaryEntry {
  return {
    word,
    query: word,
    phonetics: [],
    meanings: [
      {
        partOfSpeech: 'noun',
        definitions: [{ definition: `Offline WordNet definition of ${word}`, synonyms: [] }],
      },
    ],
    source: {
      id: 'offline-wordnet',
      name: 'WordNet 3.1 (Offline)',
      license: 'WordNet License',
      attribution: 'WordNet 3.1',
    },
    retrievedFrom: 'offline',
    fetchedAt: Date.now(),
  };
}

describe('DictionaryService orchestration & fallback', () => {
  it('serves online lookup and caches subsequent identical lookups', async () => {
    const onlineLookup = vi.fn(async (w: string) => makeOnlineEntry(w));
    const offlineLookup = vi.fn(async (w: string) => makeOfflineEntry(w));
    const onlineProvider: DictionaryProvider = {
      id: 'free-dictionary-api',
      name: 'Online',
      isOffline: false,
      lookup: onlineLookup,
    };
    const offlineProvider: DictionaryProvider = {
      id: 'offline-wordnet',
      name: 'Offline',
      isOffline: true,
      lookup: offlineLookup,
    };

    const service = new DictionaryService({
      onlineProviders: {
        'free-dictionary-api': onlineProvider,
        'freedictionaryapi-com': onlineProvider,
      },
      offlineProvider,
      cache: new LookupCache({ storage: createMemoryStorage() }),
      getSettings: async () => DEFAULT_SETTINGS,
      isOnline: () => true,
    });

    const first = await service.lookup('ephemeral');
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.entry.retrievedFrom).toBe('online');
    }
    expect(onlineLookup).toHaveBeenCalledTimes(1);

    const second = await service.lookup('  Ephemeral! ');
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.entry.retrievedFrom).toBe('cache');
    }
    expect(onlineLookup).toHaveBeenCalledTimes(1);
    expect(offlineLookup).not.toHaveBeenCalled();
  });

  it('skips network completely when offline in auto mode and uses offline dictionary', async () => {
    const onlineLookup = vi.fn(async (w: string) => makeOnlineEntry(w));
    const offlineLookup = vi.fn(async (w: string) => makeOfflineEntry(w));
    const onlineProvider: DictionaryProvider = {
      id: 'free-dictionary-api',
      name: 'Online',
      isOffline: false,
      lookup: onlineLookup,
    };
    const offlineProvider: DictionaryProvider = {
      id: 'offline-wordnet',
      name: 'Offline',
      isOffline: true,
      lookup: offlineLookup,
    };

    const service = new DictionaryService({
      onlineProviders: {
        'free-dictionary-api': onlineProvider,
        'freedictionaryapi-com': onlineProvider,
      },
      offlineProvider,
      cache: new LookupCache({ storage: createMemoryStorage() }),
      getSettings: async () => DEFAULT_SETTINGS,
      isOnline: () => false,
    });

    const res = await service.lookup('algorithm');
    expect(onlineLookup).not.toHaveBeenCalled();
    expect(offlineLookup).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.entry.retrievedFrom).toBe('offline');
      expect(res.entry.fallbackUsed).toBe(true);
    }
  });

  it('falls back to offline dictionary when online provider fails with network/timeout/rate-limit', async () => {
    const onlineLookup = vi.fn(async () => {
      throw new DictionaryError('NETWORK_ERROR', 'Network down');
    });
    const offlineLookup = vi.fn(async (w: string) => makeOfflineEntry(w));
    const onlineProvider: DictionaryProvider = {
      id: 'free-dictionary-api',
      name: 'Online',
      isOffline: false,
      lookup: onlineLookup,
    };
    const offlineProvider: DictionaryProvider = {
      id: 'offline-wordnet',
      name: 'Offline',
      isOffline: true,
      lookup: offlineLookup,
    };

    const service = new DictionaryService({
      onlineProviders: {
        'free-dictionary-api': onlineProvider,
        'freedictionaryapi-com': onlineProvider,
      },
      offlineProvider,
      cache: new LookupCache({ storage: createMemoryStorage() }),
      getSettings: async () => ({ ...DEFAULT_SETTINGS, dictionarySource: 'online-with-fallback' }),
      isOnline: () => true,
    });

    const res = await service.lookup('serendipity');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.entry.retrievedFrom).toBe('offline');
      expect(res.entry.fallbackUsed).toBe(true);
      expect(res.entry.fallbackReason).toMatch(/unreachable/i);
    }
  });

  it('makes ZERO external requests in offline-only mode even when online', async () => {
    const onlineLookup = vi.fn(async (w: string) => makeOnlineEntry(w));
    const offlineLookup = vi.fn(async (w: string) => makeOfflineEntry(w));
    const onlineProvider: DictionaryProvider = {
      id: 'free-dictionary-api',
      name: 'Online',
      isOffline: false,
      lookup: onlineLookup,
    };
    const offlineProvider: DictionaryProvider = {
      id: 'offline-wordnet',
      name: 'Offline',
      isOffline: true,
      lookup: offlineLookup,
    };

    const settings: UserSettings = {
      ...DEFAULT_SETTINGS,
      dictionarySource: 'offline-only',
    };

    const service = new DictionaryService({
      onlineProviders: {
        'free-dictionary-api': onlineProvider,
        'freedictionaryapi-com': onlineProvider,
      },
      offlineProvider,
      cache: new LookupCache({ storage: createMemoryStorage() }),
      getSettings: async () => settings,
      isOnline: () => true,
    });

    const res = await service.lookup('syntax');
    expect(onlineLookup).not.toHaveBeenCalled();
    expect(offlineLookup).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.entry.retrievedFrom).toBe('offline');
      expect(res.entry.fallbackUsed).toBeUndefined();
    }
  });

  it('returns EXTENSION_DISABLED when WordLens is paused', async () => {
    const onlineLookup = vi.fn();
    const offlineLookup = vi.fn();
    const dummy: DictionaryProvider = {
      id: 'free-dictionary-api',
      name: 'Dummy',
      isOffline: false,
      lookup: onlineLookup,
    };
    const offline: DictionaryProvider = {
      id: 'offline-wordnet',
      name: 'Offline',
      isOffline: true,
      lookup: offlineLookup,
    };

    const service = new DictionaryService({
      onlineProviders: {
        'free-dictionary-api': dummy,
        'freedictionaryapi-com': dummy,
      },
      offlineProvider: offline,
      cache: new LookupCache({ storage: createMemoryStorage() }),
      getSettings: async () => ({ ...DEFAULT_SETTINGS, enabled: false }),
    });

    const res = await service.lookup('hello');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('EXTENSION_DISABLED');
    }
    expect(onlineLookup).not.toHaveBeenCalled();
    expect(offlineLookup).not.toHaveBeenCalled();
  });
});
