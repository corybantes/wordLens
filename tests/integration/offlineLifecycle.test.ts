import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  OfflineDictionaryDatabase,
  type BundledDictLoader,
  type CompactOfflineDictionary,
} from '../../src/providers/offlineDb';
import { OfflineWordNetProvider } from '../../src/providers/offlineWordNet';

const BUNDLED_GZ_PATH = path.resolve(process.cwd(), 'public', 'data', 'wordnet-dict.json.gz');

function createRealBundleLoader(): BundledDictLoader {
  return {
    async loadBundledJson() {
      const gzBuffer = fs.readFileSync(BUNDLED_GZ_PATH);
      const jsonText = zlib.gunzipSync(gzBuffer).toString('utf8');
      return { jsonText, compressedBytes: gzBuffer.byteLength };
    },
  };
}

describe('Offline WordNet dictionary full lifecycle (real compiled dataset + IndexedDB)', () => {
  it('installs the real 147k-word WordNet bundle into IndexedDB and resolves words, phrases, and inflections offline', async () => {
    const idbFactory = new IDBFactory();
    const db = new OfflineDictionaryDatabase({
      dbName: 'wordlens_test_real_bundle',
      loader: createRealBundleLoader(),
      idbFactory,
    });

    const initialStatus = await db.verifyIntegrity();
    expect(initialStatus.state).toBe('not-installed');

    const installed = await db.ensureInstalled();
    expect(installed.state).toBe('ready');
    expect(installed.metadata?.wordCount).toBeGreaterThan(140_000);
    expect(installed.metadata?.synsetCount).toBeGreaterThan(110_000);
    expect(installed.metadata?.sha256.length).toBeGreaterThanOrEqual(16);

    const provider = new OfflineWordNetProvider(db);

    // Frequency-ranked primary sense & multi-POS coverage (DEF-001 regression)
    const ephemeral = await provider.lookup('ephemeral');
    expect(ephemeral.retrievedFrom).toBe('offline');
    expect(ephemeral.meanings[0]?.partOfSpeech).toBe('adjective');
    expect(ephemeral.meanings[0]?.definitions[0]?.definition.toLowerCase()).toContain('short');
    expect(ephemeral.source.attribution).toContain('Princeton University');

    const runEntry = await provider.lookup('run');
    const runPosList = runEntry.meanings.map((m) => m.partOfSpeech);
    expect(runPosList[0]).toBe('verb');
    expect(runPosList).toContain('noun');

    const betterEntry = await provider.lookup('better');
    const betterPosList = betterEntry.meanings.map((m) => m.partOfSpeech);
    expect(betterPosList).toContain('adjective');
    expect(betterPosList).toContain('verb');
    expect(betterPosList).toContain('adverb');

    const bankEntry = await provider.lookup('bank');
    expect(bankEntry.meanings.map((m) => m.partOfSpeech)).toContain('noun');
    expect(bankEntry.meanings.map((m) => m.partOfSpeech)).toContain('verb');
    expect(
      bankEntry.meanings
        .find((m) => m.partOfSpeech === 'noun')
        ?.definitions.some((d) => d.definition.toLowerCase().includes('financial institution')),
    ).toBe(true);

    // Representative phrases & compounds (Section 9)
    const iceCream = await provider.lookup('ice cream');
    expect(iceCream.word).toBe('ice cream');
    expect(iceCream.meanings[0]?.partOfSpeech).toBe('noun');

    const motherInLaw = await provider.lookup('mother-in-law');
    expect(motherInLaw.word).toBe('mother-in-law');

    const wellBeing = await provider.lookup('well-being');
    expect(wellBeing.word).toBe('well-being');
    const wellBeingSpaced = await provider.lookup('well being');
    expect(wellBeingSpaced.word).toBe('well-being');

    const running = await provider.lookup('running');
    expect(running.meanings.length).toBeGreaterThan(0);

    // Regular, irregular, and possessive morphological fallback (DEF-002 regression)
    expect((await provider.lookup('stories')).word).toBe('story');
    expect((await provider.lookup('walked')).word).toBe('walk');
    expect((await provider.lookup('ran')).word).toBe('run');
    expect((await provider.lookup('went')).word).toBe('go');
    expect((await provider.lookup('children')).word).toBe('child');
    expect((await provider.lookup('geese')).word).toBe('goose');
    expect((await provider.lookup('mice')).word).toBe('mouse');
    expect((await provider.lookup("mother's")).word).toBe('mother');
    expect((await provider.lookup("children's")).word).toBe('child');
    expect((await provider.lookup('saddest')).word).toBe('sad');
    expect((await provider.lookup('hopped')).word).toBe('hop');
    expect((await provider.lookup('boxes')).word).toBe('box');
    expect((await provider.lookup('wolves')).word).toBe('wolf');
    expect((await provider.lookup('knives')).word).toBe('knife');

    // Missing word returns clean NOT_FOUND
    await expect(provider.lookup('zxqvblargle')).rejects.toMatchObject({ code: 'NOT_FOUND' });

    // Partial chunk corruption check (DEF-013 regression): delete only chunk 0 out of 24
    const openReq = idbFactory.open('wordlens_test_real_bundle', 1);
    await new Promise<void>((resolve, reject) => {
      openReq.onsuccess = () => {
        const rawDb = openReq.result;
        const tx = rawDb.transaction('synset_chunks', 'readwrite');
        tx.objectStore('synset_chunks').delete(0);
        tx.oncomplete = () => {
          rawDb.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      openReq.onerror = () => reject(openReq.error);
    });
    expect((await db.verifyIntegrity()).state).toBe('corrupted');

    await db.close();
  }, 30_000);

  it('detects corrupted offline dictionary data and recovers via rebuild', async () => {
    const idbFactory = new IDBFactory();
    const miniDict: CompactOfflineDictionary = {
      formatVersion: 1,
      version: 'mini-1',
      datasetName: 'Mini WordNet',
      license: 'WordNet License',
      attribution: 'Mini test',
      synsets: [['n', 'a small test definition', 'an example sentence', 'alpha|beta']],
      words: { alpha: [0], beta: [0] },
    };

    const db = new OfflineDictionaryDatabase({
      dbName: 'wordlens_test_corruption',
      idbFactory,
      loader: {
        async loadBundledJson() {
          const text = JSON.stringify(miniDict);
          return { jsonText: text, compressedBytes: text.length };
        },
      },
    });

    await db.ensureInstalled();

    // Reject corrupted JSON import
    await expect(db.installFromJsonText('{bad json')).rejects.toMatchObject({
      code: 'OFFLINE_DICT_CORRUPTED',
    });

    // Simulate missing synset chunk corruption by directly clearing synset_chunks store
    await db.installFromBundle();
    const openReq = idbFactory.open('wordlens_test_corruption', 1);
    await new Promise<void>((resolve, reject) => {
      openReq.onsuccess = () => {
        const rawDb = openReq.result;
        const tx = rawDb.transaction('synset_chunks', 'readwrite');
        tx.objectStore('synset_chunks').clear();
        tx.oncomplete = () => {
          rawDb.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      openReq.onerror = () => reject(openReq.error);
    });

    const corruptStatus = await db.verifyIntegrity();
    expect(corruptStatus.state).toBe('corrupted');

    // Rebuild restores full health
    const repaired = await db.installFromBundle();
    expect(repaired.state).toBe('ready');
    const provider = new OfflineWordNetProvider(db);
    const entry = await provider.lookup('alpha');
    expect(entry.meanings[0]?.definitions[0]?.definition).toBe('a small test definition');
    expect(entry.meanings[0]?.definitions[0]?.synonyms).toEqual(['beta']);

    await db.close();
  });

  it('supports updating the offline dictionary from a newer JSON pack without reinstalling the extension', async () => {
    const idbFactory = new IDBFactory();
    const db = new OfflineDictionaryDatabase({
      dbName: 'wordlens_test_update',
      idbFactory,
    });

    const v1: CompactOfflineDictionary = {
      formatVersion: 1,
      version: 'pack-v1',
      datasetName: 'TestPack',
      license: 'CC-BY 4.0',
      attribution: 'TestPack v1',
      synsets: [['n', 'original definition']],
      words: { widget: [0] },
    };
    const v2: CompactOfflineDictionary = {
      formatVersion: 1,
      version: 'pack-v2',
      datasetName: 'TestPack',
      license: 'CC-BY 4.0',
      attribution: 'TestPack v2',
      synsets: [
        ['n', 'updated widget definition'],
        ['n', 'a brand new word added in v2'],
      ],
      words: { widget: [0], wordlens: [1] },
    };

    const s1 = await db.installFromJsonText(JSON.stringify(v1));
    expect(s1.metadata?.version).toBe('pack-v1');

    const s2 = await db.installFromJsonText(JSON.stringify(v2));
    expect(s2.metadata?.version).toBe('pack-v2');
    expect(s2.metadata?.wordCount).toBe(2);
    expect(s2.metadata?.sha256).not.toBe(s1.metadata?.sha256);

    const provider = new OfflineWordNetProvider(db);
    const updatedWord = await provider.lookup('wordlens');
    expect(updatedWord.meanings[0]?.definitions[0]?.definition).toBe(
      'a brand new word added in v2',
    );

    await db.close();
  });

  it('surfaces STORAGE_QUOTA_EXCEEDED gracefully when browser storage is full', async () => {
    const quotaError = new DOMException('Quota exceeded', 'QuotaExceededError');
    const fakeIdb = {
      open() {
        const req = {} as IDBOpenDBRequest;
        queueMicrotask(() => {
          Object.defineProperty(req, 'result', {
            value: {
              objectStoreNames: { contains: () => true },
              transaction() {
                throw quotaError;
              },
              close() {},
            },
          });
          req.onsuccess?.(new Event('success'));
        });
        return req;
      },
    } as unknown as IDBFactory;

    const db = new OfflineDictionaryDatabase({
      dbName: 'wordlens_test_quota',
      idbFactory: fakeIdb,
    });

    const sample: CompactOfflineDictionary = {
      formatVersion: 1,
      version: 'v1',
      datasetName: 'Test',
      license: 'Test',
      attribution: 'Test',
      synsets: [['n', 'def']],
      words: { test: [0] },
    };

    await expect(db.installFromJsonText(JSON.stringify(sample))).rejects.toMatchObject({
      code: 'STORAGE_QUOTA_EXCEEDED',
    });
    expect(db.getLastKnownStatus().state).toBe('quota-exceeded');
  });
});
