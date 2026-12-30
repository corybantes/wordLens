# WordLens Phase 1 — Independent Baseline Assessment

**Audit Date:** 2026-12-29 / 2026-12-30  
**Repository Path:** `c:\Users\RAIDER GE76\Desktop\Extension\wordLens`  
**Version (`package.json`):** `1.0.0` (`private: true`)  
**Git Status:** `NO_GIT_REPO` (no `.git` directory present; no baseline commit SHA exists).

---

## 1. Environment & Tooling Baseline

| Component | Verified Value | Notes |
|---|---|---|
| OS | Windows | PowerShell 5.1 shell |
| Node.js | `v24.11.1` | `jsdom@31.3.0` emits `EBADENGINE` warning requiring `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0` (non-blocking) |
| npm | `11.6.2` | `package-lock.json` present (`99,077` bytes) |
| Installed Firefox | `152.0.6` | `C:\Program Files\Mozilla Firefox\firefox.exe` |
| Installed Chrome | `159.0.8154.113` | `C:\Program Files\Google\Chrome\Application\chrome.exe` |
| Installed Edge | `159.0.4402.78` | `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` |

---

## 2. Project Structure Baseline

- **`src/` (28 files):**
  - `src/types/`: `dictionary.ts`, `settings.ts`, `messages.ts`
  - `src/core/`: `textNormalizer.ts`, `sanitizer.ts`, `messageValidator.ts`, `cache.ts`, `settingsStore.ts`, `dictionaryService.ts`
  - `src/providers/`: `freeDictionaryApi.ts`, `freeDictionaryCom.ts`, `offlineDb.ts`, `offlineWordNet.ts`
  - `src/platform/`: `browserApi.ts`, `restrictedPages.ts`
  - `src/background/index.ts`
  - `src/content/`: `index.ts`, `selectionIcon.ts`, `floatingPopup.ts`
  - `src/ui/`: `definitionView.ts`, `theme.ts`, `popup.{html,ts}`, `sidebar.{html,ts}`, `options.{html,ts}`
  - `src/styles/common.css`, `src/vite-env.d.ts`
- **`scripts/` (7 files):** `build-offline-dict.mjs`, `generate-icons.mjs`, `build-manifests.mjs`, `build-manifests.d.mts`, `build-extension.mjs`, `verify-manifests.mjs`, `package-extension.mjs`
- **`public/`:** `icons/{icon.svg,icon-16.png,icon-32.png,icon-48.png,icon-128.png}`, `data/{wordnet-dict.json.gz,wordnet-meta.json,WORDNET_LICENSE.txt}`
- **`tests/`:** 9 unit suites (`tests/unit/`), 3 integration suites (`tests/integration/`), 1 real-browser E2E suite (`tests/e2e/browser.spec.mjs`, `fixture.html`, `sample.pdf`, `generate-sample-pdf.mjs`)
- **`docs/`:** `ARCHITECTURE.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `TESTING.md`, `DEPLOYMENT.md`, `DICTIONARY_PROVIDERS.md`, `PDF_COMPATIBILITY.md`, `ROADMAP.md`, `PHASE2_OCR_PROPOSAL.md`
- **`dist/` & `artifacts/`:** Unpacked builds (`dist/{firefox,chrome,edge}`) and packages (`artifacts/wordlens-{firefox-v1.0.0.xpi,firefox-v1.0.0.zip,chrome-v1.0.0.zip,edge-v1.0.0.zip}`, ~`4.72 MB` / `4.50 MiB` each).
- **Missing root/release legal artifacts:** No root `LICENSE` file, no `THIRD_PARTY_NOTICES.txt` (critical because `webextension-polyfill@0.12.0` under MPL-2.0 is bundled inside built JS files).

---

## 3. Existing Scripts (`package.json`) & Baseline Execution Results

| Script | Baseline Exit Code | Observed Outcome |
|---|---|---|
| `npm run format:check` | **1 (FAIL)** | **30 files failed Prettier formatting check.** |
| `npm run typecheck` | 0 (PASS) | 0 TypeScript errors (`tsc --noEmit`). |
| `npm run lint` | 0 (PASS) | 0 errors, 0 warnings (`eslint src tests scripts`). |
| `npm test` | 0 (PASS) | 12 test files / 52 tests passed (`vitest v5.1.2`). |
| `npm run test:coverage` | **1 (FAIL)** | `MISSING DEPENDENCY Cannot find dependency '@vitest/coverage-v8'`. |
| `npm run verify:manifests` | 0 (PASS) | `firefox`, `chrome`, `edge` manifests verified. |
| `npm audit` (prior run) | 0 (PASS) | 0 vulnerabilities reported; re-verified in Milestone 5. |

---

## 4. Existing Permissions Baseline

- **Firefox (`dist/firefox/manifest.json`):**
  - `permissions`: `["activeTab", "contextMenus", "scripting", "storage"]`
  - `host_permissions`: `["https://api.dictionaryapi.dev/*", "https://freedictionaryapi.com/*"]`
  - `content_scripts`: `matches: ["http://*/*", "https://*/*"]`, `js: ["content.js"]`, `run_at: "document_idle"`
  - `background`: `{ "scripts": ["background.js"] }`, `sidebar_action`: `sidebar.html`, `gecko.id`: `wordlens@wordlens.dev`, `strict_min_version`: `140.0`, `data_collection_permissions.required`: `["none"]`
  - `commands.define-selection`: `Alt+Shift+D`
  - `content_security_policy.extension_pages`: `"script-src 'self'; object-src 'self';"`
- **Chrome & Edge (`dist/chrome/manifest.json`, `dist/edge/manifest.json`):**
  - Same as Firefox except `permissions` adds `"sidePanel"`, uses `background.service_worker: "background.js"`, `side_panel.default_path: "sidebar.html"`, `minimum_chrome_version: "116"`, and omits `sidebar_action` and `browser_specific_settings`.

---

## 5. Existing Dictionary Providers, Dataset & Initial Audit Observations

- **Online providers:** `FreeDictionaryApiProvider` (`https://api.dictionaryapi.dev/api/v2/entries/en/{word}`) and `FreeDictionaryComProvider` (`https://freedictionaryapi.com/api/v1/entries/en/{word}`).
- **Bundled offline dataset (`public/data/wordnet-dict.json.gz`):**
  - Independently verified counts: `147,478` words, `117,791` synsets, `4,662,937` bytes gzipped, `14,850,066` bytes uncompressed, SHA-256 `10dc777b982620d53e8a739b6742c67253afd63eb34b7770a216d2959b2440c5` (matches `wordnet-meta.json`).
  - **CRITICAL BASELINE DATA-QUALITY FINDINGS (Verified directly on `wordnet-dict.json.gz`):**
    1. **Wrong sense ordering & missing POS senses:** `build-offline-dict.mjs` parses `data.{noun,verb,adj,adv}` in byte-offset order instead of frequency-ordered `index.{noun,verb,adj,adv}` and applies a global 8-sense cap across POS. Consequently, `"run"` returns `"a score in baseball..."` and drops all 41 verb senses; `"bank"` returns `"a flight maneuver..."`; `"story"` returns `"floor of a building"`; `"better"` drops adjective/adverb/verb senses!
    2. **Irregular forms missing offline:** `ran`, `went`, `children`, `geese`, `mice`, `boxes`, `wolves`, `knives` are not directly indexed; `offlineWordNet.ts` handles regular `-es`/`-ves`/`-ies` (`stories`, `boxes`, `wolves`, `knives`), but fails on irregular forms (`ran`, `went`, `children`, `geese`, `mice`) and possessives (`mother's`).
- **Missing Baseline Evidence (to be resolved in QA/Audit):**
  - No `npm ci` clean-install verification recorded yet.
  - No real code coverage metrics (`test:coverage` broken).
  - No real manual/automated verification of Google Chrome (`dist/chrome`) beyond manifest validation (previous E2E skipped Chrome due to Chrome 137+ CLI `--load-extension` block).
  - No live measurements of startup time, lookup latency, or IndexedDB footprint.
  - No third-party license audit covering `webextension-polyfill` (MPL-2.0) or transitive dev dependencies.
  - No SHA-256 checksums or archive-content inspection report for `artifacts/*`.
