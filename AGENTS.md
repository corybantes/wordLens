# AGENTS.md — WordLens Handover & Agent Memory

This document is the primary handover reference for developers and future AI agents working on **WordLens**. It reflects the exact implemented state of the repository.

---

## 1. Project Objectives & Confirmed Product Requirements

WordLens is a lightweight, privacy-conscious, cross-browser English dictionary extension supporting both online and offline lookups on webpages and supported PDF documents.

| Requirement | Confirmed Decision | Current Status |
|---|---|---|
| Initial language | English only | Implemented |
| Activation methods | Keyboard (`Alt+Shift+D`), Context menu (`"Define selection"`), Selection icon | All 3 implemented & independently configurable |
| No auto-lookup on highlight | Must only look up on explicit user action | Enforced & verified in E2E |
| Definition presentation | Configurable: Floating popup (default), Browser sidebar, Toolbar popup | All 3 implemented with graceful fallback |
| Online + Offline in Phase 1 | Both mandatory in Phase 1 | Implemented (Wiktionary APIs + bundled WordNet 3.1) |
| Initial browser | Mozilla Firefox (MV3) | Built, packaged, & E2E verified on Firefox 152.0.6 |
| Future/companion browsers | Google Chrome & Microsoft Edge (MV3) | Built, packaged, & E2E verified on Edge 159 (Chromium) |
| User accounts / Paid services | None permitted in Phase 1 | Zero accounts, zero paid services, zero backend |
| Phase 2 OCR / Image recognition | **NOT AUTHORIZED** without explicit written owner approval | Design proposal only (`docs/PHASE2_OCR_PROPOSAL.md`); **zero OCR code/deps** |

---

## 2. Current Implementation Status

**Phase 1 is COMPLETE, independently audited & remediated (16 defects found & fixed), manually tested and confirmed working by the owner across Chrome, Firefox, and Microsoft Edge, MIT-licensed (`LICENSE`, `Copyright (c) 2026 corybantes`), and rated `READY FOR PUBLIC RELEASE` (awaiting only owner-controlled store/GitHub publication).**

- All Phase 1 source code, serialized idempotent `ContextMenuManager` (`src/background/contextMenuManager.ts`), opaque Light/Dark/System Shadow DOM themes (`:host([data-theme=...])` + live `prefers-color-scheme` sync), frequency-ranked offline WordNet compiler (`wordnet-3.1-wordlens-2`), MIT `LICENSE` + `THIRD_PARTY_NOTICES.txt` verifier, and deterministic `.xpi`/`.zip` + AMO source archive + `SHA256SUMS.txt` packager are implemented and passing.
- `npm run test:coverage`: **13 files / 63 tests passing** (**79.37% lines**, unit, integration, context-menu lifecycle, Shadow DOM theme opacity, real 147,478-word frequency-ranked offline IndexedDB lifecycle, XSS/security/licensing audit).
- `npm run test:e2e`: **Firefox 152.0.6 PASSED** (opaque light bg `rgb(255, 255, 255)` + PDF.js content-script restriction confirmed), **Microsoft Edge 159 PASSED** (opaque light & dark `rgb(24, 28, 36)` across floating/popup/sidebar + 5 screenshots captured).
- **Manual QA Sign-Off:** Owner manually verified `dist/chrome/`, `dist/firefox/`, and `dist/edge/` and confirmed WordLens works across all three browsers (`MANUAL_SMOKE_TEST_GUIDE.md`). Firefox built-in PDF.js restrictions (keyboard shortcuts & floating popups unavailable due to Mozilla Bug 1454760) are recorded as a documented browser platform limitation (not a defect); right-click → `"Define selection"` → Sidebar remains the documented supported workflow (not claimed independently verified).
- `npm run format:check`: **0 issues**; `npm run typecheck`: **0 errors**; `npm run lint`: **0 errors, 0 warnings**; `npm audit`: **0 vulnerabilities**.
- Deterministic release packages built in `artifacts/` with verified checksums in `artifacts/SHA256SUMS.txt`: `wordlens-firefox-v1.0.0.xpi`, `wordlens-firefox-v1.0.0.zip`, `wordlens-chrome-v1.0.0.zip`, `wordlens-edge-v1.0.0.zip` (`4.60 MB` each), plus `wordlens-source-v1.0.0.zip` (`437.5 KB`).

---

## 3. Architecture & Folder Structure

```text
wordLens/
├── package.json                 # Minimal deps (runtime: webextension-polyfill only)
├── tsconfig.json                # Strict TypeScript config
├── vitest.config.ts             # Vitest + jsdom config
├── eslint.config.js             # ESLint 10 + typescript-eslint + no-eval rules
├── scripts/
│   ├── build-offline-dict.mjs   # Compiles node_modules/wordnet-db -> public/data/wordnet-dict.json.gz
│   ├── generate-icons.mjs       # Pure-Node SVG + PNG (16/32/48/128) icon generator
│   ├── build-manifests.mjs      # Generates browser-specific MV3 manifests (firefox/chrome/edge)
│   ├── build-extension.mjs      # Programmatic Vite 8 multi-target builder
│   ├── verify-manifests.mjs     # Audits permissions, CSP, assets, no eval/OCR
│   └── package-extension.mjs    # Pure-Node deterministic .xpi/.zip packager
├── public/
│   ├── icons/                   # icon.svg, icon-{16,32,48,128}.png
│   └── data/
│       ├── wordnet-dict.json.gz # 4.45 MB gzipped WordNet 3.1 (147,478 words, 117,791 synsets)
│       ├── wordnet-meta.json    # Build metadata & SHA-256 checksum
│       └── WORDNET_LICENSE.txt  # Required Princeton WordNet license & disclaimer
├── src/
│   ├── types/                   # dictionary.ts, settings.ts, messages.ts
│   ├── core/                    # textNormalizer, sanitizer, messageValidator, cache, settingsStore, dictionaryService
│   ├── providers/               # freeDictionaryApi, freeDictionaryCom, offlineDb, offlineWordNet
│   ├── platform/                # browserApi (polyfill + gesture-safe sidebar/popup), restrictedPages
│   ├── background/index.ts      # MV3 event page / service worker coordinator
│   ├── content/                 # index.ts, selectionIcon.ts, floatingPopup.ts (Shadow DOM)
│   ├── ui/                      # definitionView.ts, theme.ts, popup.*, sidebar.*, options.*
│   └── styles/common.css        # Light & dark theme CSS tokens + shared styles
├── tests/
│   ├── unit/                    # 9 unit test suites
│   ├── integration/             # offlineLifecycle, uiRendering, securityAudit
│   └── e2e/                     # fixture.html, sample.pdf, generate-sample-pdf.mjs, browser.spec.mjs
└── docs/                        # ARCHITECTURE, TECHNICAL_DECISIONS, SECURITY, TESTING,
                                 # DEPLOYMENT, DICTIONARY_PROVIDERS, PDF_COMPATIBILITY,
                                 # ROADMAP, PHASE2_OCR_PROPOSAL
```

---

## 4. Key Engineering & Design Decisions

1. **Vanilla TypeScript + Shadow DOM (no React):** Tiny injected bundle, zero CSS bleed via `:host { all: initial; }`, strict `textContent`-only rendering (zero `innerHTML`).
2. **Default keyboard shortcut `Alt+Shift+D` (not `Alt+D`):** Official Mozilla docs & browser behavior confirm `Alt+D` is hardcoded for address-bar focus on Windows/Linux and types `∂` on macOS. Users can customize via browser extension shortcuts.
3. **Bundled Frequency-Ranked WordNet 3.1 + Sharded IndexedDB (`4.54 MB` gzipped):** Compiled from `wordnet-db` using Princeton WordNet's frequency-ordered `index.{noun,verb,adj,adv}` files (up to 4 senses per POS, ordered by `tagsense_cnt`) so polysemous words (`run`, `better`, `bank`, `story`) show their primary sense first and retain all relevant parts of speech. Decompressed via native `DecompressionStream('gzip')` into 27 alphabetical word shards + 24 synset chunks (`< 1.7s` install in `fake-indexeddb`, `169.6 ms` raw decompress+parse). Includes regular, irregular (`ran`, `went`, `children`, `geese`, `mice`), and possessive morphological fallback, full chunk-count integrity verification, one-click rebuild, and JSON-pack updating without reinstall.
4. **Synchronous User-Gesture Panel Opening:** Background keeps `cachedSettings` warm so `browser.sidebarAction.open()` (Firefox) and `chrome.sidePanel.open()` (Chrome/Edge) are invoked synchronously *before* any `await` inside `contextMenus.onClicked` / `commands.onCommand`.
5. **Strict Separation of Cache vs Offline DB:** Online cache lives in `browser.storage.local` (`wordlens_lookup_cache_v1`, 7-day TTL, 300-entry LRU, in-flight deduplication); permanent offline WordNet lives in IndexedDB (`wordlens_offline_dictionary_v1`).

---

## 5. Browser Compatibility & PDF Limitations

- **Firefox MV3 (`dist/firefox`):** Uses `background.scripts`, `sidebar_action`, and `browser_specific_settings.gecko` (`id: "wordlens@wordlens.dev"`, `strict_min_version: "140.0"`, `data_collection_permissions.required: ["none"]`).
- **Chrome / Edge MV3 (`dist/chrome`, `dist/edge`):** Uses `background.service_worker`, `side_panel`, and `sidePanel` permission.
- **PDF.js Limitation (Empirically Verified on Firefox 152.0.6):** Firefox's built-in PDF.js viewer blocks content scripts (Bugzilla #1454760). Right-click **"Define selection"** works via `info.selectionText` and automatically falls back to the **WordLens Sidebar**. Keyboard shortcut (`Alt+Shift+D`) and Selection Icon cannot inject into PDF.js; pressing the shortcut on a PDF opens the Sidebar with guidance.

---

## 6. Security & Coding Conventions

- **Never** use `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, or `new Function`.
- **Always** validate incoming extension messages via `src/core/messageValidator.ts` and preserve `isExtensionPageSender` checks on privileged messages.
- **Always** validate external URLs with `sanitizeHttpsUrl` / `sanitizeAudioUrl` before attaching to DOM links or `Audio`.
- **Never** log user-selected text or add telemetry/history permissions.
- Keep `content.js` and `background.js` bundled as self-contained IIFE outputs (classic scripts required for MV3 `content_scripts`).
- Always preserve `THIRD_PARTY_NOTICES.txt` (including `webextension-polyfill` MPL-2.0 source notice) and `public/data/WORDNET_LICENSE.txt` in all distributions.

---

## 7. Testing Instructions

```bash
npm run typecheck
npm run lint
npm test
npm run build:all
npm run verify:manifests
npm run package
npm run test:e2e
```

---

## 8. Features That MUST NOT Be Implemented Without Explicit Approval

- **Phase 2 OCR / Image Recognition (`Tesseract.js`, WASM binaries, `wasm-unsafe-eval` CSP, `captureVisibleTab` / screenshot capture workflows).**
- Paid APIs, user authentication, cloud backends, or telemetry.
- Disabling Firefox's native PDF viewer or bundling a custom PDF.js viewer.

---

## 9. Instructions for the Next AI Agent

1. Read this `AGENTS.md`, `docs/ARCHITECTURE.md`, and `docs/ROADMAP.md` before making changes.
2. **Do not start Phase 2 OCR** unless the user explicitly provides written approval in the conversation.
3. Whenever changing manifests, permissions, providers, or build tooling, re-run `npm run typecheck && npm run lint && npm test && npm run build:all && npm run verify:manifests && npm run package` and update `AGENTS.md` and relevant `docs/*.md`.
4. If adding a new offline dataset (such as Open English WordNet CC-BY 4.0), compile it to the `CompactOfflineDictionary` (`formatVersion: 1`) schema defined in `src/providers/offlineDb.ts` and verify its license & attribution notice are bundled.
