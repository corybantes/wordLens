# Technical Decisions Log (ADR Summary)

This document records major engineering decisions, evaluated alternatives, rationale, and trade-offs for WordLens Phase 1.

---

## TD-01: Vanilla TypeScript + Shadow DOM Instead of React

- **Decision:** Build all extension UI (floating popup, selection icon, toolbar popup, sidebar, options page) with modular vanilla TypeScript, shared DOM builders (`src/ui/definitionView.ts`), and Shadow DOM isolation.
- **Alternatives Considered:** React / Preact.
- **Rationale:**
  - Keeps injected content-script bundle minimal (`~20 KB`) with instant mount/unmount and zero framework runtime overhead on every visited tab.
  - Enforces XSS resistance by construction via `document.createElement` + `textContent` (zero `innerHTML` sinks).
  - Shadow DOM with `:host { all: initial; }` prevents host webpage stylesheets from corrupting the floating popup or selection icon.
  - Minimizes npm dependency surface (only 1 runtime dependency: `webextension-polyfill`).
- **Consequences:** Slightly more verbose DOM helper code than JSX, offset by a clean shared `definitionView.ts` reused across all three presentation modes.

---

## TD-02: Default Keyboard Shortcut Changed from `Alt+D` to `Alt+Shift+D`

- **Decision:** Use `Alt+Shift+D` as the default manifest `commands.define-selection` shortcut instead of the brief's suggested `Alt+D`.
- **Alternatives Considered:** `Alt+D`, `Ctrl+Shift+D`.
- **Rationale (Evidence from Mozilla MDN & Browser Behavior):**
  - On Windows and Linux, `Alt+D` is a hardcoded native browser shortcut in Firefox, Chrome, and Edge that focuses the address bar and overrides extension commands.
  - On macOS, `Alt+D` (Option+D) types the character `∂` on standard keyboard layouts.
  - `Ctrl+Shift+D` collides with "Bookmark All Tabs" in Firefox and Chrome.
  - `Alt+Shift+D` avoids browser/OS collisions across Windows, Linux, and macOS while remaining easy to press.
- **Consequences:** Users who prefer another shortcut can customize it natively in Firefox (`about:addons` → Manage Extension Shortcuts), Chrome (`chrome://extensions/shortcuts`), or Edge (`edge://extensions/shortcuts`).

---

## TD-03: Bundled Compressed WordNet 3.1 + Sharded IndexedDB Offline Dictionary

- **Decision:** Compile Princeton WordNet 3.1 (`wordnet-db`) at build time into a single gzipped compact JSON asset (`public/data/wordnet-dict.json.gz`, `4.45 MB`) bundled inside the extension, decompressed on first use via native `DecompressionStream('gzip')` into sharded IndexedDB (`27` word shards + `24` synset chunks).
- **Alternatives Considered:**
  1. Downloading an offline dictionary pack from an external server on first run.
  2. Shipping a tiny 5,000-word curated JSON list.
  3. Storing 147,478 individual IndexedDB records (one key per word).
- **Rationale:**
  - **Zero external server dependency:** Works offline immediately after installation with no third-party hosting required.
  - **Verified permissive license:** Princeton WordNet 3.0/3.1 allows free redistribution, modification, and commercial use with copyright notice and disclaimer (`public/data/WORDNET_LICENSE.txt` bundled).
  - **Store-friendly size:** Total extension package is `4.50 MB` — well under Firefox AMO's `200 MB` limit and Chromium store limits.
  - **Fast install & lookup:** Sharding into 51 IndexedDB objects reduces first-run indexing from ~25 seconds to `< 1 second` and keeps lookups under `5 ms`.
  - **Updatable without reinstalling:** Settings includes an "Update from JSON Pack…" importer (`IMPORT_OFFLINE_DICT`) that validates formatVersion, recomputes SHA-256, and atomically replaces IndexedDB shards.
- **Consequences:** Adds `~4.45 MB` to extension package size and `~15 MB` to local IndexedDB storage; WordNet 3.1 does not include IPA phonetics or audio clips (those are provided by online Wiktionary APIs when online).

---

## TD-04: Primary & Secondary Free Online Dictionary Providers

- **Decision:** Use **Free Dictionary API (`https://api.dictionaryapi.dev/api/v2/entries/en/{word}`)** as the default online provider, with **FreeDictionaryAPI.com (`https://freedictionaryapi.com/api/v1/entries/en/{word}`)** available as a configurable secondary provider behind the `DictionaryProvider` abstraction.
- **Alternatives Considered:** Paid dictionary APIs (Oxford, Merriam-Webster commercial tiers), Open Dictionary API (`opendictionary.dev`).
- **Rationale:**
  - Both selected providers require no API key, no user accounts, and no paid plan, and serve structured Wiktionary JSON with IPA phonetics, parts of speech, definitions, usage examples, synonyms, and license attribution.
  - `dictionaryapi.dev` additionally provides Wikimedia Commons HTTPS pronunciation audio URLs.
  - Abstracting providers behind `DictionaryProvider` allows swapping or adding new providers (such as `opendictionary.dev`) without touching any UI or orchestration code.
- **Consequences:** Both services are community-operated free endpoints with IP-based rate limits (`~450 req / 5 min` for `dictionaryapi.dev`; `1,000 req / hr` for `freedictionaryapi.com`). WordLens mitigates rate limits via local 7-day caching, in-flight deduplication, and automatic fallback to offline WordNet on HTTP 429 or network errors.

---

## TD-05: Browser-Specific Manifest V3 Builds via Programmatic Vite Pipeline

- **Decision:** Build three separate, reproducible MV3 outputs (`dist/firefox`, `dist/chrome`, `dist/edge`) using a programmatic Vite build script (`scripts/build-extension.mjs`) and manifest generator (`scripts/build-manifests.mjs`).
- **Alternatives Considered:** Single shared `manifest.json` with mixed Firefox/Chrome keys; third-party Vite extension plugins.
- **Rationale:**
  - Firefox MV3 uses `background.scripts`, `sidebar_action`, and `browser_specific_settings.gecko` (including `data_collection_permissions`), while Chrome/Edge use `background.service_worker`, `side_panel`, and the `sidePanel` permission.
  - Building `content.js` and `background.js` as self-contained IIFE bundles avoids ES module import incompatibilities in classic content scripts and works uniformly across Firefox event pages and Chromium service workers.
  - Pure-Node deterministic ZIP/XPI packaging (`scripts/package-extension.mjs`) removes vulnerable third-party archiving dependencies and keeps `npm audit` at **0 vulnerabilities**.

---

## TD-06: Synchronous User-Gesture Panel Opening for Sidebars & PDFs

- **Decision:** Maintain a warm in-memory snapshot (`cachedSettings`) in the background script so `contextMenus.onClicked` and `commands.onCommand` can invoke `browser.sidebarAction.open()` (Firefox) or `chrome.sidePanel.open()` (Chrome/Edge) synchronously **before** any `await`.
- **Rationale:** Both Firefox and Chromium revoke the user-gesture token across `await` boundaries, causing `sidePanel.open()` / `sidebarAction.open()` to throw if settings are fetched asynchronously first.
- **Consequences:** Seamless fallback to the Sidebar panel when a user right-clicks `"Define selection"` inside Firefox's built-in PDF.js viewer or on restricted browser pages.
