import { describe, expect, it, vi } from 'vitest';
import { LookupCache, type KeyValueStorage } from '../../src/core/cache';
import type { DictionaryEntry } from '../../src/types/dictionary';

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

function makeEntry(
  word: string,
  sourceId: DictionaryEntry['source']['id'] = 'free-dictionary-api',
): DictionaryEntry {
  return {
    word,
    query: word,
    phonetics: [],
    meanings: [
      { partOfSpeech: 'noun', definitions: [{ definition: `Meaning of ${word}`, synonyms: [] }] },
    ],
    source: {
      id: sourceId,
      name: sourceId === 'offline-wordnet' ? 'WordNet' : 'Free Dictionary API',
      license: 'CC BY-SA',
      attribution: 'Test',
    },
    retrievedFrom: sourceId === 'offline-wordnet' ? 'offline' : 'online',
    fetchedAt: Date.now(),
  };
}

describe('LookupCache', () => {
  it('stores and retrieves successful online entries with retrievedFrom="cache"', async () => {
    const cache = new LookupCache({ storage: createMemoryStorage() });
    await cache.set('free-dictionary-api', 'ephemeral', makeEntry('ephemeral'));

    const hit = await cache.get('free-dictionary-api', 'ephemeral');
    expect(hit).not.toBeNull();
    expect(hit?.word).toBe('ephemeral');
    expect(hit?.retrievedFrom).toBe('cache');
  });

  it('never caches offline dictionary entries', async () => {
    const cache = new LookupCache({ storage: createMemoryStorage() });
    await cache.set('offline-wordnet', 'ephemeral', makeEntry('ephemeral', 'offline-wordnet'));
    expect(await cache.get('offline-wordnet', 'ephemeral')).toBeNull();
  });

  it('expires entries after TTL elapses', async () => {
    let nowMs = 1_000_000;
    const cache = new LookupCache({
      storage: createMemoryStorage(),
      ttlMs: 5000,
      now: () => nowMs,
    });

    await cache.set('free-dictionary-api', 'lucid', makeEntry('lucid'));
    expect(await cache.get('free-dictionary-api', 'lucid')).not.toBeNull();

    nowMs += 6000;
    expect(await cache.get('free-dictionary-api', 'lucid')).toBeNull();
  });

  it('evicts least-recently-used entries when maxEntries is exceeded', async () => {
    let nowMs = 1000;
    const cache = new LookupCache({
      storage: createMemoryStorage(),
      maxEntries: 2,
      now: () => (nowMs += 10),
    });

    await cache.set('p', 'first', makeEntry('first'));
    await cache.set('p', 'second', makeEntry('second'));
    // Touch 'first' so 'second' becomes LRU
    await cache.get('p', 'first');
    await cache.set('p', 'third', makeEntry('third'));

    expect(await cache.get('p', 'first')).not.toBeNull();
    expect(await cache.get('p', 'second')).toBeNull();
    expect(await cache.get('p', 'third')).not.toBeNull();
  });

  it('deduplicates concurrent in-flight requests for the same word', async () => {
    const cache = new LookupCache({ storage: createMemoryStorage() });
    let resolveFetch!: (value: DictionaryEntry) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<DictionaryEntry>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const key = cache.makeKey('free-dictionary-api', 'ubiquitous');
    const p1 = cache.deduplicate(key, fetcher);
    const p2 = cache.deduplicate(key, fetcher);

    expect(fetcher).toHaveBeenCalledTimes(1);
    resolveFetch(makeEntry('ubiquitous'));

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.word).toBe('ubiquitous');
    expect(r2.word).toBe('ubiquitous');
  });

  it('persists LRU access timestamps across simulated service-worker restarts', async () => {
    const sharedStorage = createMemoryStorage();
    let nowMs = 1000;
    const cache1 = new LookupCache({
      storage: sharedStorage,
      maxEntries: 2,
      now: () => (nowMs += 10),
    });
    await cache1.set('p', 'first', makeEntry('first'));
    await cache1.set('p', 'second', makeEntry('second'));
    // Touch 'first' so 'second' becomes LRU
    await cache1.get('p', 'first');

    // Simulate MV3 worker restart with fresh LookupCache instance reading same storage
    const cache2 = new LookupCache({
      storage: sharedStorage,
      maxEntries: 2,
      now: () => (nowMs += 10),
    });
    await cache2.set('p', 'third', makeEntry('third'));

    expect(await cache2.get('p', 'first')).not.toBeNull();
    expect(await cache2.get('p', 'second')).toBeNull();
    expect(await cache2.get('p', 'third')).not.toBeNull();
  });

  it('prevents stale in-flight write-back after cache.clear() (generation guard)', async () => {
    const cache = new LookupCache({ storage: createMemoryStorage() });
    const genBeforeClear = cache.getGeneration();
    await cache.clear();
    await cache.set('p', 'stale', makeEntry('stale'), genBeforeClear);
    expect(await cache.get('p', 'stale')).toBeNull();
  });

  it('supports stats, targeted invalidation, and full clear', async () => {
    const cache = new LookupCache({ storage: createMemoryStorage() });
    await cache.set('p', 'alpha', makeEntry('alpha'));
    await cache.set('p', 'beta', makeEntry('beta'));

    const stats = await cache.getStats();
    expect(stats.entryCount).toBe(2);
    expect(stats.estimatedBytes).toBeGreaterThan(0);

    await cache.invalidate('p', 'alpha');
    expect(await cache.get('p', 'alpha')).toBeNull();
    expect(await cache.get('p', 'beta')).not.toBeNull();

    await cache.clear();
    expect((await cache.getStats()).entryCount).toBe(0);
  });
});
