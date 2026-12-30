import type { DictionaryEntry } from '../types/dictionary';
import type { CacheStats } from '../types/messages';

export interface KeyValueStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

interface CachedRecord {
  entry: DictionaryEntry;
  storedAt: number;
  lastAccessedAt: number;
  expiresAt: number;
}

type CacheStoreData = Record<string, CachedRecord>;

export const CACHE_STORAGE_KEY = 'wordlens_lookup_cache_v1';
export const DEFAULT_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const DEFAULT_MAX_CACHE_ENTRIES = 300;

export interface LookupCacheOptions {
  storage: KeyValueStorage;
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

/**
 * Lightweight persistent cache for successful online dictionary lookups.
 * Separate from the permanent offline WordNet dataset.
 * Features: TTL expiration, LRU eviction, in-flight request deduplication,
 * and strict exclusion of failed/error responses.
 */
export class LookupCache {
  private readonly storage: KeyValueStorage;
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;
  private readonly inFlight = new Map<string, Promise<DictionaryEntry>>();
  private loaded = false;
  private records: CacheStoreData = {};
  private clearGeneration = 0;

  constructor(options: LookupCacheOptions) {
    this.storage = options.storage;
    this.ttlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS;
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_CACHE_ENTRIES;
    this.now = options.now ?? (() => Date.now());
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) {
      return;
    }
    try {
      const raw = await this.storage.get(CACHE_STORAGE_KEY);
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        this.records = raw as CacheStoreData;
      } else {
        this.records = {};
      }
    } catch {
      this.records = {};
    }
    this.loaded = true;
    await this.pruneExpired();
  }

  private async persist(): Promise<void> {
    try {
      await this.storage.set(CACHE_STORAGE_KEY, this.records);
    } catch {
      // If storage quota is tight, evict half the oldest entries and retry once
      this.evictOldest(Math.max(1, Math.floor(Object.keys(this.records).length / 2)));
      try {
        await this.storage.set(CACHE_STORAGE_KEY, this.records);
      } catch {
        // Non-fatal: cache remains in memory for current session
      }
    }
  }

  private async pruneExpired(): Promise<void> {
    const current = this.now();
    let changed = false;
    for (const [key, record] of Object.entries(this.records)) {
      if (!record || typeof record.expiresAt !== 'number' || record.expiresAt <= current) {
        delete this.records[key];
        changed = true;
      }
    }
    if (changed) {
      await this.persist();
    }
  }

  private evictOldest(targetCount: number): void {
    const entries = Object.entries(this.records).sort(
      (a, b) => (a[1]?.lastAccessedAt ?? 0) - (b[1]?.lastAccessedAt ?? 0),
    );
    const excess = entries.length - targetCount;
    if (excess <= 0) {
      return;
    }
    for (let i = 0; i < excess; i++) {
      const item = entries[i];
      if (item) {
        delete this.records[item[0]];
      }
    }
  }

  public makeKey(providerId: string, normalizedWord: string): string {
    return `${providerId}::${normalizedWord.toLowerCase()}`;
  }

  public async get(providerId: string, normalizedWord: string): Promise<DictionaryEntry | null> {
    await this.ensureLoaded();
    const key = this.makeKey(providerId, normalizedWord);
    const record = this.records[key];
    if (!record) {
      return null;
    }
    const current = this.now();
    if (record.expiresAt <= current) {
      delete this.records[key];
      await this.persist();
      return null;
    }
    record.lastAccessedAt = current;
    await this.persist();
    return {
      ...record.entry,
      retrievedFrom: 'cache',
    };
  }

  public async set(
    providerId: string,
    normalizedWord: string,
    entry: DictionaryEntry,
    expectedGeneration?: number,
  ): Promise<void> {
    // Only cache valid online entries with at least one meaning
    if (!entry || entry.meanings.length === 0 || entry.source.id === 'offline-wordnet') {
      return;
    }
    if (expectedGeneration !== undefined && expectedGeneration !== this.clearGeneration) {
      return;
    }
    await this.ensureLoaded();
    if (expectedGeneration !== undefined && expectedGeneration !== this.clearGeneration) {
      return;
    }
    const key = this.makeKey(providerId, normalizedWord);
    const current = this.now();
    this.records[key] = {
      entry: {
        ...entry,
        retrievedFrom: 'online',
      },
      storedAt: current,
      lastAccessedAt: current,
      expiresAt: current + this.ttlMs,
    };

    if (Object.keys(this.records).length > this.maxEntries) {
      this.evictOldest(this.maxEntries);
    }

    await this.persist();
  }

  public getGeneration(): number {
    return this.clearGeneration;
  }

  /**
   * Deduplicates simultaneous in-flight lookups for the same key so concurrent triggers
   * never produce duplicate upstream HTTP requests.
   */
  public deduplicate(
    key: string,
    fetcher: () => Promise<DictionaryEntry>,
  ): Promise<DictionaryEntry> {
    const existing = this.inFlight.get(key);
    if (existing) {
      return existing;
    }

    const promise = fetcher().finally(() => {
      this.inFlight.delete(key);
    });

    this.inFlight.set(key, promise);
    return promise;
  }

  public async invalidate(providerId: string, normalizedWord: string): Promise<void> {
    await this.ensureLoaded();
    const key = this.makeKey(providerId, normalizedWord);
    if (key in this.records) {
      delete this.records[key];
      await this.persist();
    }
  }

  public async clear(): Promise<void> {
    this.clearGeneration += 1;
    this.records = {};
    this.loaded = true;
    await this.storage.remove(CACHE_STORAGE_KEY);
  }

  public async getStats(): Promise<CacheStats> {
    await this.ensureLoaded();
    await this.pruneExpired();
    const serialized = JSON.stringify(this.records);
    return {
      entryCount: Object.keys(this.records).length,
      estimatedBytes: new TextEncoder().encode(serialized).length,
      maxEntries: this.maxEntries,
      ttlMs: this.ttlMs,
    };
  }
}
