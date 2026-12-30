# Dictionary Providers & Offline Dataset Evaluation

## 1. Online Providers Investigated

| Provider | Endpoint | Auth / Cost | Documented Rate Limit | Source Data & License | Attribution Required | Audio Support | Selected? |
|---|---|---|---|---|---|---|---|
| **Free Dictionary API** (`dictionaryapi.dev`) | `GET https://api.dictionaryapi.dev/api/v2/entries/en/{word}` | Free, no API key | ~450 req / 5 min per IP (fair-use) | Wiktionary (CC BY-SA 3.0 / 4.0) + Wikimedia Commons audio | Credit Wiktionary & license | Yes (HTTPS MP3/OGG when available) | **Primary Online Provider** |
| **FreeDictionaryAPI.com** (`freedictionaryapi.com`) | `GET https://freedictionaryapi.com/api/v1/entries/en/{word}` | Free, no API key | 1,000 req / hour per IP (UTC hourly reset, HTTP 429) | Wiktionary (CC BY-SA 4.0) | Visible link to FreeDictionaryAPI.com & source Wiktionary page | Phonetics text (no direct audio in v1) | **Secondary Online Provider (User-selectable)** |
| **Open Dictionary API** (`opendictionary.dev`) | `GET https://api.opendictionary.dev/api/v2/entries/en/{word}` | Free, no API key | 100 req / 10 sec per IP | Wiktextract / kaikki.org (CC BY-SA 4.0) | Credit Wiktionary / CC BY-SA 4.0 | Yes (v3 extended) | Evaluated; compatible drop-in option for future addition |

> **Important Note on Free APIs:** None of the free online APIs guarantee unlimited uptime or unlimited throughput. WordLens treats online APIs as best-effort enrichment backed by local 7-day caching, in-flight deduplication, HTTP 429 handling, and seamless automatic fallback to the local offline WordNet dictionary.

---

## 2. Offline English Datasets Investigated

| Dataset | Coverage | Quality | License | Redistribution Rights | Size | Selected? |
|---|---|---|---|---|---|---|
| **Princeton WordNet 3.1** (via `wordnet-db`) | **147,478** words & multi-word phrases, **117,791** synsets | High lexical accuracy, POS, concise definitions, usage examples, rich synset synonyms | WordNet 3.0/3.1 License (Princeton University) | Explicitly grants free use, copy, modification, and commercial/non-commercial distribution with copyright notice & disclaimer | `14.16 MB` compact JSON → **`4.45 MB` gzipped** | **Selected for Phase 1** |
| **Open English WordNet (OEWN 2025/2026)** (`en-word.net`) | ~160,000+ words (active community fork of WordNet 3.1) | Modernized vocabulary, ongoing updates | CC-BY 4.0 | Free redistribution & commercial use with attribution | `~9.5 MB` ZIP | Strong future upgrade path via JSON Pack Importer |
| **Wiktionary / Kaikki.org JSONL dumps** | 1M+ entries | Very rich (IPA, etymology, translations) | CC BY-SA 4.0 | Redistributable with ShareAlike attribution | Hundreds of MBs – >1 GB | Too large to bundle inside a lightweight browser extension |

---

## 3. Selected Offline Dataset Details & Licensing

- **Dataset:** WordNet 3.1 lexical database compiled reproducibly by `scripts/build-offline-dict.mjs` from `node_modules/wordnet-db/dict`.
- **Compiled Metrics (`wordnet-3.1-wordlens-2`, frequency-ranked via `index.{noun,verb,adj,adv}`):**
  - Indexed words & phrases: **147,478**
  - Synsets: **117,791**
  - Uncompressed compact JSON: **14.14 MB**
  - Bundled gzipped asset (`public/data/wordnet-dict.json.gz`): **4.54 MB**
  - SHA-256 integrity hash recorded in `public/data/wordnet-meta.json` and recomputed on install.
- **License & Required Attribution (Bundled in `public/data/WORDNET_LICENSE.txt`):**
  > WordNet 3.0 Copyright 2006 by Princeton University. All rights reserved.
  > Permission to use, copy, modify and distribute this software and database and its documentation for any purpose and without fee or royalty is hereby granted, provided that you agree to comply with the copyright notice and statements, including the disclaimer. The name of Princeton University or Princeton may not be used in advertising or publicity pertaining to distribution of the software and/or database.
- **Offline Phonetics Note:** WordNet 3.1 does not contain IPA phonetics or audio recordings. When offline, WordLens displays the word, part of speech, primary & secondary definitions, usage examples, synonyms, and attribution cleanly without broken audio controls.

---

## 4. Offline Installation, Integrity & Update Mechanism

1. **First-time install:** On `runtime.onInstalled` (or lazily on the first offline lookup), `OfflineDictionaryDatabase` reads the bundled `data/wordnet-dict.json.gz`, decompresses it locally with the browser's native `DecompressionStream('gzip')`, verifies structural integrity, computes SHA-256, and writes `27` alphabetical word shards + `24` synset chunks (`5,000` synsets each) atomically into IndexedDB (`wordlens_offline_dictionary_v1`).
2. **Storage requirements:** `4.50 MB` extension package on disk + `~15–20 MB` IndexedDB storage.
3. **Corruption & quota handling:**
   - `verifyIntegrity()` validates metadata fields and verifies word shards and synset chunks are non-empty.
   - Missing/corrupt records trigger `OFFLINE_DICT_CORRUPTED`, and users can one-click **Verify / Rebuild Bundled Dictionary** in Settings.
   - `QuotaExceededError` is caught and surfaced as `STORAGE_QUOTA_EXCEEDED` without crashing the extension.
4. **Updating without reinstalling the extension:**
   - Users can import a newer `CompactOfflineDictionary` JSON pack (e.g., compiled from a future OEWN release) via **Settings → Offline Dictionary Dataset → Update from JSON Pack…**, which validates the schema and atomically replaces the IndexedDB stores.

---

## 5. Failure Handling & Fallback Behavior

| Failure Condition | User-Visible Behavior |
|---|---|
| Browser offline (`navigator.onLine === false`) in `auto` mode | Skips network completely; serves offline WordNet with clear notice banner. |
| Online timeout (`> 6s`), network error, HTTP 5xx, or HTTP 429 rate limit | Automatically falls back to offline WordNet with reason banner; if not found offline either, shows clear error & retry hint. |
| Online HTTP 404 | Attempts offline WordNet (helpful for WordNet compounds/technical terms); if absent in both, displays `"No definition for …"`. |
| `offline-only` mode | Strictly queries IndexedDB WordNet; zero external network requests. |

---

## 6. How to Add or Replace a Dictionary Provider

1. Create a new class implementing `DictionaryProvider` (`src/types/dictionary.ts`) in `src/providers/`.
2. Normalize its raw payload into `DictionaryEntry`, running all strings through `sanitizePlainText` and URLs through `sanitizeHttpsUrl` / `sanitizeAudioUrl`.
3. Register the provider ID in `src/types/settings.ts` (`OnlineProviderId`), `src/core/messageValidator.ts`, `src/background/index.ts`, and the Settings dropdown (`src/ui/options.html`).
4. Add its origin to `host_permissions` in `scripts/build-manifests.mjs` and add unit tests in `tests/unit/providers.test.ts`.
