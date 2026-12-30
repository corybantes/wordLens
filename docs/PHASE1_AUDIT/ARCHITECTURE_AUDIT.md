# WordLens Phase 1 — Independent Architecture Audit

## 1. Executive Assessment

The Phase 1 architecture is **clean, modular, well-typed, and maintainable**. Business logic (`src/core/`, `src/providers/`) is strictly decoupled from browser WebExtensions APIs (`src/platform/`, `src/background/`, `src/content/`, `src/ui/`), enabling deterministic unit and integration testing in Node/jsdom without browser coupling.

During this audit, several subtle architectural defects were identified and fixed (see `DEFECT_REGISTER.md`): WordNet frequency-index ordering, irregular morphology, lookup sequence race conditions, selection-icon user-gesture ordering, cache LRU persistence across MV3 worker restarts, live settings sync in Popup/Sidebar, and partial IndexedDB chunk integrity checks.

---

## 2. Module Boundaries & Dependency Graph Review

- **Circular dependencies:** **None detected.** Dependency flow is strictly acyclic:
  `types/` ← `core/` ← `providers/` ← `background/` & `ui/` & `content/`.
- **Single responsibility:** Each module has a clear, focused role (`textNormalizer`, `sanitizer`, `messageValidator`, `cache`, `settingsStore`, `dictionaryService`, `offlineDb`, `offlineWordNet`, `freeDictionaryApi`, `freeDictionaryCom`, `restrictedPages`, `browserApi`).
- **UI sharing without duplication:** `src/ui/definitionView.ts` is shared across Floating Popup (Shadow DOM), Toolbar Popup, and Sidebar, eliminating duplicated rendering logic across all three presentation modes.
- **Runtime dependency minimization:** Only **1** production dependency (`webextension-polyfill@0.12.0`). Zero UI frameworks, zero telemetry SDKs, zero compression libraries (uses native `DecompressionStream('gzip')`).

---

## 3. Cross-Browser Abstraction & MV3 Lifecycle Review

- **Firefox vs. Chromium split:** Handled cleanly at build time by `scripts/build-manifests.mjs` (`background.scripts` + `sidebar_action` + `browser_specific_settings.gecko` for Firefox; `background.service_worker` + `side_panel` + `sidePanel` permission for Chrome/Edge) and at runtime by `src/platform/browserApi.ts`.
- **Event-page / Service-worker non-persistence:**
  - Settings, online cache, and `lastLookupState` are all persisted to `browser.storage.local`.
  - Offline WordNet is persisted in IndexedDB.
  - Background keeps a warm `cachedSettings` snapshot synced on startup and `storage.onChanged` so `contextMenus.onClicked`, `commands.onCommand`, and `LOOKUP_TEXT` can invoke `sidebarAction.open()` / `sidePanel.open()` synchronously before any `await`.
  - **Caveat noted:** If Chrome terminates the MV3 service worker and a cold wake-up triggers `contextMenus.onClicked` before `void syncSettingsSnapshot()` finishes resolving (~5–15ms), the synchronous `cachedSettings` defaults (`presentationMode: 'floating'`, `enabled: true`, `contextMenu: true`) are used for that initial synchronous check, while the async handler re-reads authoritative `settingsStore.get()` before performing any lookup. This is an inherent MV3 service-worker constraint; for users who changed `presentationMode` to `sidebar`, a cold-start context-menu click falls back safely via badge notification if the gesture expired, and subsequent clicks open the sidebar synchronously.
- **Event-listener & memory hygiene:**
  - Content script guards against duplicate injection via `window.__WORDLENS_CONTENT_INITIALIZED__`.
  - `FloatingPopupController` cleans up `resize`/`scroll` listeners and `requestAnimationFrame` in `destroy()`, and uses passive scroll/resize listeners.
  - `SelectionIconController` creates a single reused Shadow DOM host element per tab rather than creating/leaking DOM nodes on every highlight.

---

## 4. Extensibility Assessment (Including Future Phase 2 Readiness Without Implementing OCR)

- **Adding a new online provider:** Cleanly supported via `DictionaryProvider` interface; requires zero UI changes beyond adding a dropdown option in `options.html`.
- **Updating offline datasets (e.g., Open English WordNet CC-BY 4.0):** Supported without reinstalling via `CompactOfflineDictionary` (`formatVersion: 1`) and Settings JSON Pack Importer.
- **Future Phase 2 OCR readiness (recommendation only, NOT implemented):** Because `DictionaryService` accepts any normalized string and `src/ui/definitionView.ts` is reusable inside extension pages, a future authorized Phase 2 OCR pipeline can feed extracted words straight into `LOOKUP_TEXT` without refactoring Phase 1 core modules.

---

## 5. Maintainability Verdict

Another engineer unfamiliar with the codebase can understand, build, test, and extend WordLens directly from `AGENTS.md`, `docs/ARCHITECTURE.md`, and the strongly typed `src/` modules.
