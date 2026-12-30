# WordLens Phase 1 — Final QA Results

**Execution Date:** 2026-12-30  
**Environment:** Windows, Node `v24.11.1`, npm `11.6.2`, Firefox `152.0.6`, Microsoft Edge `159.0.4402.78`, Google Chrome `159.0.8154.113`.

---

## 1. Automated Command Matrix (Post-Remediation)

| Command | Exit Code | Result | Key Metrics / Warnings |
|---|---|---|---|
| `npm run format:check` | `0` | **PASS** | All matched files conform to Prettier code style (improved from 30 failures at baseline). |
| `npm run typecheck` | `0` | **PASS** | `0` TypeScript errors (`tsc --noEmit`). |
| `npm run lint` | `0` | **PASS** | `0` errors, `0` warnings (`eslint src tests scripts`). |
| `npm run test:coverage` | `0` | **PASS** | **13 test files / 63 tests passed, 0 failed, 0 skipped.** V8 coverage: **79.37% lines**, **78.84% statements**, **74.86% functions**, **67.97% branches** (includes 6 new `ContextMenuManager` tests + Shadow DOM theme opacity + MIT license verifier tests). |
| `npm run dict:build` | `0` | **PASS** | Compiled frequency-ranked WordNet 3.1: `147,478` words, `117,791` synsets, `14.14 MB` JSON → `4.54 MB` gzipped, SHA-256 `14b4ee40263a92ca7eada1b01d6724d782bdf1114620a7e0d41e19d33a4a9aeb`. |
| `npm run build:all` | `0` | **PASS** | Built `dist/firefox`, `dist/chrome`, `dist/edge` with zero warnings (copies authoritative root `LICENSE` + `THIRD_PARTY_NOTICES.txt`). |
| `npm run verify:manifests` | `0` | **PASS** | Audited permissions, CSP, assets (`LICENSE` MIT, `WORDNET_LICENSE.txt`, `THIRD_PARTY_NOTICES.txt`), and zero `eval`/OCR across all 3 targets. |
| `npm run package` | `0` | **PASS** | Built 5 deterministic packages (`4.60 MB` each + `196.7 KB` source archive `wordlens-source-v1.0.0.zip`) + fresh `artifacts/SHA256SUMS.txt`. |
| `npm audit` | `0` | **PASS** | `0` vulnerabilities across all `178` packages (Note: `jsdom@31.3.0` emits non-blocking `EBADENGINE` notice on Node `24.11.1`). |
| `npm run test:e2e` | `0` | **PASS (Firefox + Edge); Chrome CLI-restricted** | See Section 2 below. |

---

## 2. Real Browser Verification Matrix

| Browser | Version | Build | Install Method | Results | Notes / Limitations |
|---|---|---|---|---|---|
| **Mozilla Firefox** | `152.0.6` | `dist/firefox` | Automated temporary add-on via WebDriver BiDi (`wordlens@wordlens.dev`) + **Owner manual test** | **PASS (Automated 7/7 + Owner Manual `FFX-01`–`FFX-03` PASS):** Content script injection; Selection icon without auto-popup; Opaque floating popup (`rgb(255, 255, 255)`); `Escape` dismissal; Long-paragraph rejection; Dynamic DOM (`ubiquitous`); Phrase (`ice cream`); Empirical PDF.js restriction check (`hasPdfViewer: true`, `wordlensDomPresent: false`). | Built-in PDF.js platform limitation (non-defect): keyboard shortcuts & floating popups are unavailable in PDF.js; documented right-click → `"Define selection"` → Sidebar fallback remains the supported workflow (not independently verified end-to-end). |
| **Microsoft Edge** | `159.0.4402.78` | `dist/edge` | Automated unpacked load via Playwright + **Owner manual test** | **PASS (Automated 8/8 + Owner Manual `EDG-01`–`EDG-03` PASS):** Selection icon + opaque light/dark floating popup; `Escape` dismissal; Long-paragraph rejection; Dynamic DOM (`ubiquitous`); `options.html` (`147,478` offline words + `offline-only` & `dark` persistence); `popup.html` phrase (`ice cream`); `sidebar.html` inflection (`stories` → `story`); 5 screenshots captured. | Console errors: 0 blocking errors. |
| **Google Chrome** | `159.0.8154.113` | `dist/chrome` | **Owner manual unpacked test** (`chrome://extensions/` → Load unpacked) | **PASS (Owner Manual `CHR-01`–`CHR-07` PASS); CLI automated sideload blocked by Chrome 137+ policy** | Owner manually confirmed WordLens works cleanly in Chrome (including **DEF-015** duplicate context-menu error and **DEF-016** popup transparency resolved). Automated CLI `--load-extension` remains unsupported on branded Chrome 137+. |

---

## 3. WordNet 3.1 Representative Quality & Performance Measurements

- **Representative words verified post-DEF-001/DEF-002 fix:**
  - `run` → verb #1 (`move fast by using one's feet...`) + noun (`a score in baseball...`)
  - `better` → verb, adjective (`comparative of 'good'...`), adverb, noun
  - `stories` → matched base lemma `story` (primary sense #1: `a message that tells the particulars...`)
  - `running` → 8 frequency-ordered noun/adj senses
  - `ice cream` → noun (`frozen dessert containing cream and sugar and flavoring`)
  - `mother-in-law` → noun (`the mother of your spouse`)
  - `well-being` & `well being` → noun (`a contented state of being happy and healthy and prosperous`)
  - Irregulars & possessives: `ran → run`, `went → go`, `children → child`, `geese → goose`, `mice → mouse`, `mother's → mother`, `children's → child`, `saddest → sad`, `hopped → hop`, `boxes → box`, `wolves → wolf`, `knives → knife`.
  - **Documented coverage limitation:** WordNet 3.1 (2011) does not contain post-2011 words like `covid`, `smartphone`, or `emoji` offline (these resolve when online via Wiktionary).
- **Measured Performance Benchmarks:**
  - Compressed bundle size: `background.js` `15.6 KB`, `content.js` `11.6 KB`, total package `4.60 MB` (`4.54 MB` gzipped WordNet + ~`56 KB` extension code/UI/icons).
  - Real WordNet gzip decompression + `JSON.parse`: **`169.6 ms`** (Node v24).
  - Full `147,478`-word IndexedDB sharded install + 24 test lookups (in `fake-indexeddb`/jsdom): **`1,655 ms`**.
  - 1,000 repeated in-memory word-shard lookups: **`0.12 ms`** (`0.0001 ms/lookup`).
