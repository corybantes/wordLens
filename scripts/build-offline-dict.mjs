import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const WORDNET_DIR = path.join(ROOT, 'node_modules', 'wordnet-db', 'dict');
const WORDNET_LICENSE_SRC = path.join(ROOT, 'node_modules', 'wordnet-db', 'LICENSE');
const OUT_DIR = path.join(ROOT, 'public', 'data');

const POS_FILES = [
  { pos: 'n', dataFile: 'data.noun', indexFile: 'index.noun' },
  { pos: 'v', dataFile: 'data.verb', indexFile: 'index.verb' },
  { pos: 'a', dataFile: 'data.adj', indexFile: 'index.adj' },
  { pos: 'r', dataFile: 'data.adv', indexFile: 'index.adv' },
];

const MAX_SENSES_PER_POS = 4;

/**
 * Splits a WordNet gloss into a concise definition and optional first usage example.
 * WordNet glosses typically look like:
 *   "anything short-lived, as an insect that lives only for a day; \"ephemeral fame\""
 */
function parseGloss(rawGloss) {
  const trimmed = rawGloss.trim();
  const quoteMatch = trimmed.match(/;\s*"([^"]+)"/);
  let example;
  let defPart = trimmed;

  if (quoteMatch && quoteMatch.index !== undefined) {
    example = quoteMatch[1].trim();
    defPart = trimmed.slice(0, quoteMatch.index).trim();
  }

  const definition = defPart.replace(/;+\s*$/, '').trim();
  return { definition, example };
}

function cleanLemma(rawLemma) {
  return rawLemma
    .replace(/\((?:a|p|ip)\)$/i, '')
    .replace(/_/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Parses a Princeton WordNet index.{pos} file to extract frequency-ranked synset offsets
 * and tag-sense frequency counts per lemma.
 *
 * WordNet index line format:
 *   lemma pos synset_cnt p_cnt [ptr_symbol...] sense_cnt tagsense_cnt synset_offset...
 */
function parseIndexFile(filePath) {
  const entries = new Map();
  if (!fs.existsSync(filePath)) {
    return entries;
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);

  for (const line of lines) {
    if (!line || line.startsWith('  ')) {
      continue;
    }
    const tokens = line.trim().split(/\s+/);
    if (tokens.length < 7) {
      continue;
    }
    const lemma = cleanLemma(tokens[0]);
    const synsetCnt = Number.parseInt(tokens[2], 10);
    const pCnt = Number.parseInt(tokens[3], 10);
    if (!lemma || !Number.isFinite(synsetCnt) || !Number.isFinite(pCnt) || synsetCnt <= 0) {
      continue;
    }

    const tagsenseIdx = 4 + pCnt + 1;
    const offsetsStart = tagsenseIdx + 1;
    const tagsenseCnt = Number.parseInt(tokens[tagsenseIdx], 10) || 0;
    const offsets = tokens.slice(offsetsStart, offsetsStart + synsetCnt);

    if (offsets.length > 0) {
      entries.set(lemma, { tagsenseCnt, offsets });
    }
  }
  return entries;
}

function buildOfflineDictionary() {
  if (!fs.existsSync(WORDNET_DIR)) {
    throw new Error(`wordnet-db directory not found at ${WORDNET_DIR}. Run npm install first.`);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const synsets = [];
  // Map `${pos}:${offset}` -> synsetId
  const offsetToSynsetId = new Map();
  // Fallback map for any lemma found in data.* but missing from index.*
  const fallbackWords = new Map();

  // Pass 1: Build compact synset table from data.{noun,verb,adj,adv}
  for (const { pos, dataFile } of POS_FILES) {
    const filePath = path.join(WORDNET_DIR, dataFile);
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    for (const line of lines) {
      if (!line || line.startsWith('  ')) {
        continue;
      }
      const pipeIdx = line.indexOf('|');
      if (pipeIdx === -1) {
        continue;
      }

      const header = line.slice(0, pipeIdx).trim().split(/\s+/);
      const rawGloss = line.slice(pipeIdx + 1).trim();
      if (header.length < 5 || !rawGloss) {
        continue;
      }

      const synsetOffset = header[0];
      const wordCount = Number.parseInt(header[3], 16);
      if (!synsetOffset || !Number.isFinite(wordCount) || wordCount <= 0) {
        continue;
      }

      const lemmas = [];
      for (let i = 0; i < wordCount; i++) {
        const rawLemma = header[4 + i * 2];
        if (!rawLemma) {
          break;
        }
        const cleaned = cleanLemma(rawLemma);
        if (cleaned && !lemmas.includes(cleaned)) {
          lemmas.push(cleaned);
        }
      }

      if (lemmas.length === 0) {
        continue;
      }

      const { definition, example } = parseGloss(rawGloss);
      if (!definition) {
        continue;
      }

      const synsetId = synsets.length;
      const synonymsStr = lemmas.length > 1 ? lemmas.slice(0, 7).join('|') : undefined;

      const tuple = [pos, definition];
      if (example || synonymsStr) {
        tuple.push(example ?? '');
      }
      if (synonymsStr) {
        tuple.push(synonymsStr);
      }
      synsets.push(tuple);
      offsetToSynsetId.set(`${pos}:${synsetOffset}`, synsetId);

      for (const lemma of lemmas) {
        let list = fallbackWords.get(lemma);
        if (!list) {
          list = [];
          fallbackWords.set(lemma, list);
        }
        if (list.length < MAX_SENSES_PER_POS) {
          list.push(synsetId);
        }
      }
    }
  }

  // Pass 2: Assemble frequency-ordered, multi-POS synset lists from index.{noun,verb,adj,adv}
  // Each lemma collects POS buckets sorted by tagsenseCnt (most common POS first)
  // and keeps up to MAX_SENSES_PER_POS frequency-ranked senses per POS.
  const lemmaPosBuckets = new Map();

  for (const { pos, indexFile } of POS_FILES) {
    const indexMap = parseIndexFile(path.join(WORDNET_DIR, indexFile));
    for (const [lemma, { tagsenseCnt, offsets }] of indexMap.entries()) {
      const ids = [];
      for (const offset of offsets) {
        const id = offsetToSynsetId.get(`${pos}:${offset}`);
        if (id !== undefined && !ids.includes(id)) {
          ids.push(id);
          if (ids.length >= MAX_SENSES_PER_POS) {
            break;
          }
        }
      }
      if (ids.length === 0) {
        continue;
      }
      let buckets = lemmaPosBuckets.get(lemma);
      if (!buckets) {
        buckets = [];
        lemmaPosBuckets.set(lemma, buckets);
      }
      buckets.push({ pos, tagsenseCnt, ids });
    }
  }

  const words = Object.create(null);
  for (const [lemma, buckets] of lemmaPosBuckets.entries()) {
    // Order POS groups by tagsenseCnt descending (so e.g. "run" shows verb before noun, "better" shows adj first)
    buckets.sort((a, b) => b.tagsenseCnt - a.tagsenseCnt);
    const merged = [];
    for (const bucket of buckets) {
      for (const id of bucket.ids) {
        if (!merged.includes(id)) {
          merged.push(id);
        }
      }
    }
    if (merged.length > 0) {
      words[lemma] = merged;
    }
  }

  // Add any lemmas only present in data.* (safety net)
  for (const [lemma, ids] of fallbackWords.entries()) {
    if (!words[lemma] && ids.length > 0) {
      words[lemma] = ids;
    }
  }

  const dataset = {
    formatVersion: 1,
    version: 'wordnet-3.1-wordlens-2',
    datasetName: 'WordNet 3.1',
    license: 'WordNet 3.0/3.1 License (Princeton University)',
    attribution:
      'WordNet 3.1 lexical database. WordNet 3.0 Copyright 2006 by Princeton University. All rights reserved.',
    synsets,
    words,
  };

  const jsonText = JSON.stringify(dataset);
  const sha256 = crypto.createHash('sha256').update(jsonText, 'utf8').digest('hex');
  const compressed = zlib.gzipSync(Buffer.from(jsonText, 'utf8'), { level: 9 });

  const gzPath = path.join(OUT_DIR, 'wordnet-dict.json.gz');
  const metaPath = path.join(OUT_DIR, 'wordnet-meta.json');
  const licenseDest = path.join(OUT_DIR, 'WORDNET_LICENSE.txt');

  fs.writeFileSync(gzPath, compressed);
  if (fs.existsSync(WORDNET_LICENSE_SRC)) {
    fs.copyFileSync(WORDNET_LICENSE_SRC, licenseDest);
  }

  const wordCount = Object.keys(words).length;
  const meta = {
    version: dataset.version,
    datasetName: dataset.datasetName,
    license: dataset.license,
    attribution: dataset.attribution,
    wordCount,
    synsetCount: synsets.length,
    uncompressedBytes: Buffer.byteLength(jsonText, 'utf8'),
    compressedBytes: compressed.byteLength,
    sha256,
    builtAt: new Date().toISOString(),
  };

  fs.writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

  console.log(
    `[dict:build] Built frequency-ranked offline WordNet dictionary: ${wordCount.toLocaleString()} words, ${synsets.length.toLocaleString()} synsets`,
  );
  console.log(
    `[dict:build] Uncompressed: ${(meta.uncompressedBytes / (1024 * 1024)).toFixed(2)} MB | Gzipped: ${(meta.compressedBytes / (1024 * 1024)).toFixed(2)} MB`,
  );
  console.log(`[dict:build] SHA-256: ${sha256}`);
}

buildOfflineDictionary();
