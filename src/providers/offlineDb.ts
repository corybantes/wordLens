import {
  DictionaryError,
  type OfflineDictionaryMetadata,
  type OfflineDictionaryStatus,
} from '../types/dictionary';

export type CompactSynsetTuple = [
  pos: string,
  definition: string,
  example?: string,
  synonyms?: string,
];

export interface CompactOfflineDictionary {
  formatVersion: 1;
  version: string;
  datasetName: string;
  license: string;
  attribution: string;
  synsets: CompactSynsetTuple[];
  words: Record<string, number[]>;
}

export interface BundledDictLoader {
  loadBundledJson(): Promise<{ jsonText: string; compressedBytes: number }>;
}

export const OFFLINE_DB_NAME = 'wordlens_offline_dictionary_v1';
export const OFFLINE_DB_VERSION = 1;
export const SYNSET_CHUNK_SIZE = 5000;

const STORE_META = 'meta';
const STORE_WORD_SHARDS = 'word_shards';
const STORE_SYNSET_CHUNKS = 'synset_chunks';
const META_KEY = 'current';

interface WordShardRecord {
  shard: string;
  words: Record<string, number[]>;
}

interface SynsetChunkRecord {
  chunkId: number;
  items: CompactSynsetTuple[];
}

export function getWordShardKey(word: string): string {
  const first = word.trim().toLowerCase().charAt(0);
  return first >= 'a' && first <= 'z' ? first : '_';
}

export async function computeSha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  if (
    typeof crypto !== 'undefined' &&
    crypto.subtle &&
    typeof crypto.subtle.digest === 'function'
  ) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic FNV-1a 64-bit-like hex digest if SubtleCrypto is unavailable in a test context
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    h1 ^= b;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= b + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function validateCompactDictionary(raw: unknown): CompactOfflineDictionary {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new DictionaryError(
      'OFFLINE_DICT_CORRUPTED',
      'Offline dictionary payload is not a valid JSON object.',
    );
  }

  const obj = raw as Record<string, unknown>;
  if (obj.formatVersion !== 1) {
    throw new DictionaryError(
      'OFFLINE_DICT_CORRUPTED',
      `Unsupported offline dictionary formatVersion: ${String(obj.formatVersion)}.`,
    );
  }
  if (
    typeof obj.version !== 'string' ||
    typeof obj.datasetName !== 'string' ||
    typeof obj.license !== 'string' ||
    typeof obj.attribution !== 'string' ||
    !Array.isArray(obj.synsets) ||
    !obj.words ||
    typeof obj.words !== 'object' ||
    Array.isArray(obj.words)
  ) {
    throw new DictionaryError(
      'OFFLINE_DICT_CORRUPTED',
      'Offline dictionary is missing required metadata, synsets, or word index.',
    );
  }

  if (obj.synsets.length === 0 || Object.keys(obj.words).length === 0) {
    throw new DictionaryError('OFFLINE_DICT_CORRUPTED', 'Offline dictionary dataset is empty.');
  }

  return obj as unknown as CompactOfflineDictionary;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

/**
 * Manages the permanent offline dictionary stored in IndexedDB.
 * Supports initial installation from the bundled compressed package,
 * integrity validation, repair/rebuild, user-initiated updates from JSON,
 * and fast sharded word & synset lookups.
 */
export class OfflineDictionaryDatabase {
  private readonly dbName: string;
  private readonly loader?: BundledDictLoader;
  private readonly idbFactory: IDBFactory | undefined;
  private dbPromise: Promise<IDBDatabase> | null = null;
  private installPromise: Promise<OfflineDictionaryStatus> | null = null;
  private currentStatus: OfflineDictionaryStatus = { state: 'not-installed' };

  constructor(options?: { dbName?: string; loader?: BundledDictLoader; idbFactory?: IDBFactory }) {
    this.dbName = options?.dbName ?? OFFLINE_DB_NAME;
    this.loader = options?.loader;
    this.idbFactory =
      options?.idbFactory ?? (typeof indexedDB !== 'undefined' ? indexedDB : undefined);
  }

  private async openDb(): Promise<IDBDatabase> {
    if (!this.idbFactory) {
      throw new DictionaryError(
        'OFFLINE_DICT_UNAVAILABLE',
        'IndexedDB is not available in this environment.',
      );
    }

    if (this.dbPromise) {
      return this.dbPromise;
    }

    const factory = this.idbFactory;
    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(this.dbName, OFFLINE_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META);
        }
        if (!db.objectStoreNames.contains(STORE_WORD_SHARDS)) {
          db.createObjectStore(STORE_WORD_SHARDS, { keyPath: 'shard' });
        }
        if (!db.objectStoreNames.contains(STORE_SYNSET_CHUNKS)) {
          db.createObjectStore(STORE_SYNSET_CHUNKS, { keyPath: 'chunkId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        this.dbPromise = null;
        reject(req.error ?? new Error('Failed to open IndexedDB'));
      };
    });

    return this.dbPromise;
  }

  public async close(): Promise<void> {
    if (!this.dbPromise) {
      return;
    }
    try {
      const db = await this.dbPromise;
      db.close();
    } catch {
      // ignore close errors
    } finally {
      this.dbPromise = null;
    }
  }

  public async getMetadata(): Promise<OfflineDictionaryMetadata | null> {
    const db = await this.openDb();
    const tx = db.transaction(STORE_META, 'readonly');
    const meta = await requestToPromise<OfflineDictionaryMetadata | undefined>(
      tx.objectStore(STORE_META).get(META_KEY),
    );
    return meta ?? null;
  }

  /**
   * Verifies that metadata exists and that at least one word shard & synset chunk are readable and intact.
   */
  public async verifyIntegrity(): Promise<OfflineDictionaryStatus> {
    try {
      const db = await this.openDb();
      const tx = db.transaction([STORE_META, STORE_WORD_SHARDS, STORE_SYNSET_CHUNKS], 'readonly');
      const meta = await requestToPromise<OfflineDictionaryMetadata | undefined>(
        tx.objectStore(STORE_META).get(META_KEY),
      );

      if (!meta) {
        this.currentStatus = { state: 'not-installed' };
        return this.currentStatus;
      }

      if (
        !meta.version ||
        typeof meta.wordCount !== 'number' ||
        meta.wordCount <= 0 ||
        typeof meta.synsetCount !== 'number' ||
        meta.synsetCount <= 0 ||
        typeof meta.sha256 !== 'string'
      ) {
        this.currentStatus = {
          state: 'corrupted',
          metadata: meta,
          errorMessage: 'Offline dictionary metadata is incomplete or corrupted.',
        };
        return this.currentStatus;
      }

      const shardCount = await requestToPromise<number>(tx.objectStore(STORE_WORD_SHARDS).count());
      const chunkCount = await requestToPromise<number>(
        tx.objectStore(STORE_SYNSET_CHUNKS).count(),
      );
      const expectedChunks = Math.ceil(meta.synsetCount / SYNSET_CHUNK_SIZE);

      if (shardCount === 0 || chunkCount < expectedChunks) {
        this.currentStatus = {
          state: 'corrupted',
          metadata: meta,
          errorMessage:
            'Offline dictionary index records are missing or incomplete. Rebuild to restore.',
        };
        return this.currentStatus;
      }

      this.currentStatus = {
        state: 'ready',
        metadata: meta,
      };
      return this.currentStatus;
    } catch (err) {
      this.currentStatus = {
        state: 'error',
        errorMessage:
          err instanceof Error ? err.message : 'Unable to access offline dictionary storage.',
      };
      return this.currentStatus;
    }
  }

  /**
   * Ensures the offline dictionary is installed and verified in IndexedDB.
   * Automatically installs from the bundled dictionary asset on first run.
   */
  public async ensureInstalled(): Promise<OfflineDictionaryStatus> {
    const status = await this.verifyIntegrity();
    if (status.state === 'ready') {
      return status;
    }
    return this.installFromBundle();
  }

  public async installFromBundle(): Promise<OfflineDictionaryStatus> {
    if (this.installPromise) {
      return this.installPromise;
    }

    if (!this.loader) {
      this.currentStatus = {
        state: 'error',
        errorMessage: 'No bundled offline dictionary loader is configured.',
      };
      return this.currentStatus;
    }

    this.currentStatus = { state: 'installing' };
    this.installPromise = (async () => {
      try {
        const { jsonText, compressedBytes } = await this.loader!.loadBundledJson();
        return await this.installFromJsonText(jsonText, compressedBytes);
      } catch (err) {
        if (err instanceof DictionaryError) {
          this.currentStatus = {
            state:
              err.code === 'STORAGE_QUOTA_EXCEEDED'
                ? 'quota-exceeded'
                : err.code === 'OFFLINE_DICT_CORRUPTED'
                  ? 'corrupted'
                  : 'error',
            errorMessage: err.message,
          };
          return this.currentStatus;
        }
        this.currentStatus = {
          state: 'error',
          errorMessage:
            err instanceof Error ? err.message : 'Failed to install bundled offline dictionary.',
        };
        return this.currentStatus;
      } finally {
        this.installPromise = null;
      }
    })();

    return this.installPromise;
  }

  /**
   * Parses, validates, and atomically installs a CompactOfflineDictionary JSON document into IndexedDB.
   * Used both for initial bundled installation and for user-triggered offline dictionary updates.
   */
  public async installFromJsonText(
    jsonText: string,
    compressedBytes?: number,
  ): Promise<OfflineDictionaryStatus> {
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(jsonText);
    } catch (err) {
      const error = new DictionaryError(
        'OFFLINE_DICT_CORRUPTED',
        'Offline dictionary file contains invalid JSON.',
        { cause: err },
      );
      this.currentStatus = { state: 'corrupted', errorMessage: error.message };
      throw error;
    }

    const dataset = validateCompactDictionary(parsedRaw);
    const sha256 = await computeSha256Hex(jsonText);

    // Partition words into 27 alphabetical shards
    const shardMap = new Map<string, Record<string, number[]>>();
    let wordCount = 0;

    for (const [word, synsetIds] of Object.entries(dataset.words)) {
      if (!Array.isArray(synsetIds) || synsetIds.length === 0) {
        continue;
      }
      const lower = word.toLowerCase();
      const shardKey = getWordShardKey(lower);
      let shard = shardMap.get(shardKey);
      if (!shard) {
        shard = {};
        shardMap.set(shardKey, shard);
      }
      shard[lower] = synsetIds;
      wordCount++;
    }

    if (wordCount === 0) {
      const error = new DictionaryError(
        'OFFLINE_DICT_CORRUPTED',
        'Offline dictionary contains no valid word entries.',
      );
      this.currentStatus = { state: 'corrupted', errorMessage: error.message };
      throw error;
    }

    const metadata: OfflineDictionaryMetadata = {
      version: dataset.version,
      datasetName: dataset.datasetName,
      license: dataset.license,
      attribution: dataset.attribution,
      wordCount,
      synsetCount: dataset.synsets.length,
      sha256,
      installedAt: Date.now(),
      compressedBytes: compressedBytes ?? new TextEncoder().encode(jsonText).length,
    };

    try {
      const db = await this.openDb();
      const tx = db.transaction([STORE_META, STORE_WORD_SHARDS, STORE_SYNSET_CHUNKS], 'readwrite');
      const metaStore = tx.objectStore(STORE_META);
      const wordStore = tx.objectStore(STORE_WORD_SHARDS);
      const synsetStore = tx.objectStore(STORE_SYNSET_CHUNKS);

      metaStore.clear();
      wordStore.clear();
      synsetStore.clear();

      for (const [shard, words] of shardMap.entries()) {
        wordStore.put({ shard, words } satisfies WordShardRecord);
      }

      for (let i = 0; i < dataset.synsets.length; i += SYNSET_CHUNK_SIZE) {
        const chunkId = Math.floor(i / SYNSET_CHUNK_SIZE);
        const items = dataset.synsets.slice(i, i + SYNSET_CHUNK_SIZE);
        synsetStore.put({ chunkId, items } satisfies SynsetChunkRecord);
      }

      metaStore.put(metadata, META_KEY);
      await transactionDone(tx);

      this.currentStatus = {
        state: 'ready',
        metadata,
      };
      return this.currentStatus;
    } catch (err) {
      if (isQuotaError(err)) {
        const quotaErr = new DictionaryError(
          'STORAGE_QUOTA_EXCEEDED',
          'Insufficient browser storage quota to install the offline dictionary.',
          { cause: err },
        );
        this.currentStatus = { state: 'quota-exceeded', errorMessage: quotaErr.message };
        throw quotaErr;
      }
      const wrapped = new DictionaryError(
        'OFFLINE_DICT_UNAVAILABLE',
        err instanceof Error ? err.message : 'Failed to persist offline dictionary to IndexedDB.',
        { cause: err },
      );
      this.currentStatus = { state: 'error', errorMessage: wrapped.message };
      throw wrapped;
    }
  }

  /**
   * Looks up a normalized lowercase word/phrase and returns matching synset tuples along with dataset metadata.
   */
  public async queryWord(normalizedLowerWord: string): Promise<{
    synsets: CompactSynsetTuple[];
    metadata: OfflineDictionaryMetadata;
  } | null> {
    const status = await this.ensureInstalled();
    if (status.state !== 'ready' || !status.metadata) {
      if (status.state === 'quota-exceeded') {
        throw new DictionaryError(
          'STORAGE_QUOTA_EXCEEDED',
          status.errorMessage ?? 'Browser storage quota exceeded for offline dictionary.',
        );
      }
      if (status.state === 'corrupted') {
        throw new DictionaryError(
          'OFFLINE_DICT_CORRUPTED',
          status.errorMessage ??
            'Offline dictionary is corrupted. Rebuild it in WordLens Settings.',
        );
      }
      throw new DictionaryError(
        'OFFLINE_DICT_UNAVAILABLE',
        status.errorMessage ?? 'Offline dictionary is not available.',
      );
    }

    const db = await this.openDb();
    const shardKey = getWordShardKey(normalizedLowerWord);

    const shardTx = db.transaction(STORE_WORD_SHARDS, 'readonly');
    const shardRecord = await requestToPromise<WordShardRecord | undefined>(
      shardTx.objectStore(STORE_WORD_SHARDS).get(shardKey),
    );

    if (!shardRecord || !shardRecord.words || typeof shardRecord.words !== 'object') {
      return null;
    }

    const synsetIds = shardRecord.words[normalizedLowerWord];
    if (!Array.isArray(synsetIds) || synsetIds.length === 0) {
      return null;
    }

    // Group needed synset IDs by chunkId so we fetch only the exact chunks required
    const uniqueChunkIds = Array.from(
      new Set(synsetIds.map((id) => Math.floor(id / SYNSET_CHUNK_SIZE))),
    );

    const synsetTx = db.transaction(STORE_SYNSET_CHUNKS, 'readonly');
    const synsetStore = synsetTx.objectStore(STORE_SYNSET_CHUNKS);
    const chunkMap = new Map<number, CompactSynsetTuple[]>();

    await Promise.all(
      uniqueChunkIds.map(async (chunkId) => {
        const chunkRecord = await requestToPromise<SynsetChunkRecord | undefined>(
          synsetStore.get(chunkId),
        );
        if (chunkRecord && Array.isArray(chunkRecord.items)) {
          chunkMap.set(chunkId, chunkRecord.items);
        }
      }),
    );

    const resolved: CompactSynsetTuple[] = [];
    for (const id of synsetIds) {
      const chunkId = Math.floor(id / SYNSET_CHUNK_SIZE);
      const offset = id % SYNSET_CHUNK_SIZE;
      const chunk = chunkMap.get(chunkId);
      const tuple = chunk?.[offset];
      if (!tuple || !Array.isArray(tuple) || typeof tuple[1] !== 'string') {
        throw new DictionaryError(
          'OFFLINE_DICT_CORRUPTED',
          'Offline dictionary synset record is corrupted. Rebuild it in WordLens Settings.',
        );
      }
      resolved.push(tuple);
    }

    if (resolved.length === 0) {
      return null;
    }

    return {
      synsets: resolved,
      metadata: status.metadata,
    };
  }

  public async clearAll(): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction([STORE_META, STORE_WORD_SHARDS, STORE_SYNSET_CHUNKS], 'readwrite');
    tx.objectStore(STORE_META).clear();
    tx.objectStore(STORE_WORD_SHARDS).clear();
    tx.objectStore(STORE_SYNSET_CHUNKS).clear();
    await transactionDone(tx);
    this.currentStatus = { state: 'not-installed' };
  }

  public getLastKnownStatus(): OfflineDictionaryStatus {
    return this.currentStatus;
  }
}

/**
 * Loads the extension's bundled gzipped dictionary asset (data/wordnet-dict.json.gz)
 * using the browser's native DecompressionStream API (no external server or decompression library).
 */
export function createExtensionBundleLoader(
  getAssetUrl: (path: string) => string,
): BundledDictLoader {
  return {
    async loadBundledJson(): Promise<{ jsonText: string; compressedBytes: number }> {
      const url = getAssetUrl('data/wordnet-dict.json.gz');
      const response = await fetch(url);
      if (!response.ok) {
        throw new DictionaryError(
          'OFFLINE_DICT_UNAVAILABLE',
          `Bundled offline dictionary could not be loaded (HTTP ${response.status}).`,
        );
      }
      const compressedBuffer = await response.arrayBuffer();
      const compressedBytes = compressedBuffer.byteLength;

      if (typeof DecompressionStream !== 'function') {
        throw new DictionaryError(
          'OFFLINE_DICT_UNAVAILABLE',
          'Browser does not support DecompressionStream required to unpack offline dictionary.',
        );
      }

      const ds = new DecompressionStream('gzip');
      const stream = new Blob([compressedBuffer]).stream().pipeThrough(ds);
      const decompressedResponse = new Response(stream);
      const jsonText = await decompressedResponse.text();
      return { jsonText, compressedBytes };
    },
  };
}
