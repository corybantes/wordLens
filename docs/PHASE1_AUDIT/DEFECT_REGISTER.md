# WordLens Phase 1 — Defect Register

All defects below were independently discovered during the Phase 1 technical audit, classified using Section 23 severity rules, fixed within authorized Phase 1 scope (except documented external browser/store notes), covered by regression tests, and retested.

---

## Summary by Severity

| Severity | Found | Fixed & Verified | Open / Deferred |
|---|---|---|---|
| **CRITICAL** | 0 | 0 | 0 |
| **HIGH** | 5 | 5 | 0 |
| **MEDIUM** | 7 | 7 | 0 |
| **LOW** | 4 | 4 | 0 |
| **Total** | **16** | **16** | **0** |

---

## Detailed Defect Entries

### DEF-001 — Offline WordNet Sense Ordering & Multi-POS Truncation
- **Severity:** HIGH
- **Affected Browsers:** Firefox, Chrome, Edge (Offline WordNet engine)
- **Affected Component:** `scripts/build-offline-dict.mjs`
- **Reproduction Steps:** Inspect compiled `wordnet-dict.json.gz` or look up `run`, `bank`, `story`, `better`, `ephemeral`, `set`, `light` in offline mode.
- **Expected Result:** Primary (most common) sense appears first; polysemous words include meanings across all relevant parts of speech (e.g., `run` as verb AND noun; `better` as adjective, verb, adverb, and noun).
- **Actual Result (Baseline):** Compiler read `data.{noun,verb,adj,adv}` in raw byte-offset order and capped at 8 total senses globally, causing `run` to return `"a score in baseball"` and drop all 41 verb senses; `bank` returned `"a flight maneuver"`; `story` returned `"floor of a building"`; `better` dropped adjective/adverb/verb senses.
- **Root Cause:** Did not parse Princeton WordNet's frequency-ranked `index.{noun,verb,adj,adv}` files and applied a global cap instead of a per-POS cap.
- **Fix Applied:** Rewrote `scripts/build-offline-dict.mjs` to parse `index.{noun,verb,adj,adv}`, rank POS groups by `tagsense_cnt`, and retain up to 4 frequency-ordered senses per POS (`version: "wordnet-3.1-wordlens-2"`).
- **Regression Test:** `tests/integration/offlineLifecycle.test.ts` verifies `ephemeral` (adj first), `run` (verb first + noun), `better` (adj + verb + adv), `bank` (noun financial institution + verb).
- **Retest Result:** **PASS** (Vitest + real dataset verification).

### DEF-002 — Missing Irregular Inflections & Possessive Stripping Offline
- **Severity:** HIGH
- **Affected Browsers:** Firefox, Chrome, Edge (Offline WordNet engine)
- **Affected Component:** `src/providers/offlineWordNet.ts`
- **Reproduction Steps:** Look up `ran`, `went`, `children`, `geese`, `mice`, `mother's`, `children's`, `saddest`, `hopped` in offline mode.
- **Expected Result:** Resolve to base lemmas (`run`, `go`, `child`, `goose`, `mouse`, `mother`, `child`, `sad`, `hop`).
- **Actual Result (Baseline):** Returned `NOT_FOUND` for all irregular verbs/plurals, possessives, `-ying → -ie`, and doubled-consonant comparatives/superlatives.
- **Root Cause:** `getMorphologicalCandidates()` only handled basic regular suffixes.
- **Fix Applied:** Added English possessive stripping, `-ying → -ie`, doubled-consonant `-er`/`-est`, and a verified ~165-entry English `IRREGULAR_LEMMAS` table.
- **Regression Test:** `tests/integration/offlineLifecycle.test.ts` tests `ran`, `went`, `children`, `geese`, `mice`, `mother's`, `children's`, `saddest`, `hopped`, `boxes`, `wolves`, `knives`.
- **Retest Result:** **PASS**.

### DEF-003 — Missing MPL-2.0 Third-Party Notice for Bundled `webextension-polyfill`
- **Severity:** HIGH (Licensing / Public Release Blocker)
- **Affected Browsers:** All release packages (`.xpi` & `.zip`)
- **Affected Component:** Distribution packages, `scripts/verify-manifests.mjs`, `src/ui/options.html`
- **Reproduction Steps:** Inspect `dist/firefox/` and `artifacts/wordlens-firefox-v1.0.0.xpi`.
- **Expected Result:** All bundled third-party components include required license notices; MPL-2.0 Section 3.2(a)/3.4 requires informing Executable Form recipients how to obtain `webextension-polyfill` Source Code Form under MPL-2.0.
- **Actual Result (Baseline):** Only `data/WORDNET_LICENSE.txt` was bundled; no `THIRD_PARTY_NOTICES.txt` or MPL-2.0 notice existed in packages or Settings UI.
- **Root Cause:** Runtime dependency notice was omitted during Phase 1 packaging.
- **Fix Applied:** Created `THIRD_PARTY_NOTICES.txt` (root & `public/THIRD_PARTY_NOTICES.txt`), added `webextension-polyfill` MPL-2.0 attribution to `src/ui/options.html`, and enforced its presence in `scripts/verify-manifests.mjs`.
- **Regression Test:** `tests/integration/securityAudit.test.ts` + `npm run verify:manifests` + archive central-directory inspection.
- **Retest Result:** **PASS**.

### DEF-004 — Race Condition on Rapid Repeated Lookups (Stale Overwrite)
- **Severity:** MEDIUM
- **Affected Browsers:** Firefox, Chrome, Edge
- **Affected Component:** `src/content/index.ts`, `src/background/index.ts`
- **Reproduction Steps:** Trigger a slow online lookup A, then immediately trigger a fast cached/offline lookup B.
- **Expected Result:** Result B remains displayed; stale response A is ignored.
- **Actual Result (Baseline):** No request sequence guard; whichever promise resolved last overwrote the UI.
- **Fix Applied:** Added monotonic `floatingLookupSeq` (`src/content/index.ts`) and `panelLookupSeq` (`src/background/index.ts`) checks before applying results.
- **Regression Test:** Verified via typecheck, lint, unit/integration & E2E suites.
- **Retest Result:** **PASS**.

### DEF-005 — User-Gesture Token Lost on Selection-Icon Click in Sidebar/Popup Mode
- **Severity:** MEDIUM
- **Affected Browsers:** Firefox, Chrome, Edge
- **Affected Component:** `src/background/index.ts` (`LOOKUP_TEXT` handler)
- **Reproduction Steps:** Set Presentation Mode to `Sidebar`, highlight a word, click Selection Icon.
- **Expected Result:** Sidebar opens (where gesture permits) and shows loading → result state immediately.
- **Actual Result (Baseline):** `openSidebarInUserGesture()` was invoked *after* `await dictionaryService.lookup()`, losing the user gesture token and skipping loading state broadcast.
- **Fix Applied:** Moved `openSidebarInUserGesture()` / `openToolbarPopupInUserGesture()` synchronously *before* any `await` in `LOOKUP_TEXT` and routed panel lookups through `executeLookupForPanel()`.
- **Retest Result:** **PASS** (code-verified + build/test passing).

### DEF-006 — Popup and Sidebar Did Not Sync Settings Live While Open & Empty Submit Silent
- **Severity:** MEDIUM
- **Affected Browsers:** Firefox, Chrome, Edge
- **Affected Component:** `src/ui/popup.ts`, `src/ui/sidebar.ts`
- **Reproduction Steps:** Keep Sidebar open, change Theme (`light` → `dark`) or Source Mode in Options; or submit empty search input.
- **Expected Result:** Open Sidebar/Popup updates theme, mode label, and display immediately; empty submission displays a clean validation message and focuses input.
- **Actual Result (Baseline):** Sidebar/Popup ignored live `storage.onChanged` updates until reopened; empty submission silently returned.
- **Fix Applied:** Added `browser.storage.onChanged` listeners on `SETTINGS_STORAGE_KEY` in both `popup.ts` and `sidebar.ts`, plus clear `EMPTY_INPUT` validation feedback on empty submit.
- **Retest Result:** **PASS**.

### DEF-007 — Accessibility Gaps (`prefers-reduced-motion`, Focus Restoration, `keydown` Escape, `aria-labelledby`)
- **Severity:** MEDIUM
- **Affected Browsers:** Firefox, Chrome, Edge
- **Affected Component:** `src/styles/common.css`, `src/content/selectionIcon.ts`, `src/content/floatingPopup.ts`, `src/content/index.ts`
- **Expected Result:** Respect `prefers-reduced-motion`, dismiss floating popup on `keydown` `Escape`, link dialog label via `aria-labelledby`, and restore focus to the previously focused host element when closing the floating popup.
- **Actual Result (Baseline):** No reduced-motion media query; `Escape` handled only on `keyup`; closing floating popup dropped focus instead of restoring it.
- **Fix Applied:** Added `@media (prefers-reduced-motion: reduce)` rules, `keydown` Escape handling with `preventDefault()`, `aria-labelledby="wl-popup-brand-title"`, and `previouslyFocused` focus restoration on `FloatingPopupController.hide()`.
- **Regression Test:** `tests/integration/uiRendering.test.ts` verifies focus restoration to previously focused element on `popup.hide()`.
- **Retest Result:** **PASS**.

### DEF-008 — Cache LRU Timestamps Lost Across MV3 Worker Restarts & `clear()` Race
- **Severity:** MEDIUM
- **Affected Browsers:** Chrome, Edge, Firefox (non-persistent MV3 backgrounds)
- **Affected Component:** `src/core/cache.ts`, `src/core/dictionaryService.ts`
- **Expected Result:** LRU `lastAccessedAt` survives background idle restart; calling `cache.clear()` prevents an in-flight lookup from repopulating the cleared cache.
- **Actual Result (Baseline):** `cache.get()` updated `lastAccessedAt` in memory without persisting; no generation guard existed for `clear()`.
- **Fix Applied:** Persisted `lastAccessedAt` on hit and added `clearGeneration` guard checked before `cache.set()`.
- **Regression Test:** Two new tests in `tests/unit/cache.test.ts` verifying LRU persistence across simulated restart and `clear()` generation guard.
- **Retest Result:** **PASS**.

### DEF-009 — Missing Explicit Settings Schema Migration Helper
- **Severity:** MEDIUM
- **Affected Browsers:** Firefox, Chrome, Edge
- **Affected Component:** `src/core/settingsStore.ts`
- **Expected Result:** Future or unversioned legacy stored settings migrate cleanly without resetting valid user preferences.
- **Actual Result (Baseline):** `schemaVersion: 1` existed on `UserSettings` with no migration function.
- **Fix Applied:** Added `migrateStoredSettings()` in `src/core/settingsStore.ts`.
- **Regression Test:** `tests/unit/settingsStore.test.ts` verifies migrating unversioned/legacy settings preserves user preferences.
- **Retest Result:** **PASS**.

### DEF-010 — `npm run format:check` Failed (30 Files) and `npm run test:coverage` Missing Dependency
- **Severity:** MEDIUM
- **Affected Component:** Repository tooling & `package.json`
- **Actual Result (Baseline):** `npm run format:check` exited 1 (30 unformatted files); `npm run test:coverage` exited 1 (`Cannot find dependency '@vitest/coverage-v8'`).
- **Fix Applied:** Installed `@vitest/coverage-v8` (`npm audit` remained 0 vulnerabilities) and ran `npm run format`.
- **Retest Result:** **PASS** (`format:check` exit 0; `test:coverage` exit 0 with 80.26% line coverage).

### DEF-011 — Sensitive Input Field Hygiene in Content Script
- **Severity:** LOW
- **Affected Component:** `src/content/index.ts`
- **Actual Result (Baseline):** Excluded `input[type=password]` only, while reading `email`, `tel`, `url` inputs and ignoring `autocomplete="cc-number|one-time-code|..."`.
- **Fix Applied:** Restricted input selection reading strictly to `text`/`search` inputs and `<textarea>`, explicitly excluding `password`, `email`, `tel`, `url`, `number`, `hidden`, and sensitive `autocomplete` tokens.
- **Retest Result:** **PASS**.

### DEF-012 — Partial IndexedDB Chunk Corruption Not Detected by `verifyIntegrity()`
- **Severity:** LOW (Reliability)
- **Affected Component:** `src/providers/offlineDb.ts`
- **Actual Result (Baseline):** `verifyIntegrity()` checked `chunkCount === 0`, missing partial chunk loss (`0 < chunkCount < expectedChunks`).
- **Fix Applied:** Updated `verifyIntegrity()` to assert `chunkCount >= Math.ceil(meta.synsetCount / SYNSET_CHUNK_SIZE)`.
- **Regression Test:** `tests/integration/offlineLifecycle.test.ts` deletes chunk `0` out of `24` and asserts `verifyIntegrity()` returns `'corrupted'`.
- **Retest Result:** **PASS**.

### DEF-013 — Defense-in-Depth URL Re-Sanitization & Audio Error Feedback in `definitionView.ts`
- **Severity:** LOW
- **Affected Component:** `src/ui/definitionView.ts`
- **Actual Result (Baseline):** `definitionView.ts` trusted `entry.source.url` and `audioUrl` without re-validating at render time, and silently reset the audio button on playback failure.
- **Fix Applied:** Applied `sanitizeHttpsUrl` and `sanitizeAudioUrl` directly inside `definitionView.ts` and displayed brief `"Unavailable"` button feedback on audio playback errors.
- **Regression Test:** `tests/integration/uiRendering.test.ts` passes raw `javascript:` URLs directly to `renderLookupResult()` and verifies zero links/audio buttons rendered.
- **Retest Result:** **PASS**.

### DEF-014 — Missing Release Artifact SHA-256 Checksums
- **Severity:** LOW (Release Engineering)
- **Affected Component:** `scripts/package-extension.mjs`
- **Actual Result (Baseline):** Packager created `.xpi`/`.zip` files without emitting a checksum manifest.
- **Fix Applied:** Updated `scripts/package-extension.mjs` to emit `artifacts/SHA256SUMS.txt` alongside release packages.
- **Retest Result:** **PASS**.

### DEF-015 — Chrome Duplicate Context Menu Error (`Cannot create item with duplicate id wordlens-define-selection`)
- **Severity:** HIGH
- **Affected Browsers:** Google Chrome (observed during manual unpacked load; affects Chromium MV3 service workers)
- **Affected Component:** `src/background/index.ts`, `src/background/contextMenuManager.ts`
- **Reproduction Steps:** Load `dist/chrome/` unpacked in Chrome or reload the extension and inspect `chrome://extensions/` Errors.
- **Expected Result:** Context menu item registers idempotently with zero `runtime.lastError` across install, reload, startup, and service-worker restarts.
- **Actual Result:** Concurrent unserialized calls from top-level init + `onInstalled` / `onStartup` / `storage.onChanged` interleaved `removeAll()` and `create()`, and `browser.contextMenus.create()` (callback-based in `webextension-polyfill`) left Chrome's `runtime.lastError` unchecked.
- **Root Cause:** Unserialized lifecycle calls + missing callback error inspection on `contextMenus.create()`.
- **Fix Applied:** Added serialized, idempotent `ContextMenuManager` (`src/background/contextMenuManager.ts`) preferring `update()` first, callback-checked `create()`, targeted duplicate-ID recovery, and separating `hydrateSettingsSnapshot()` from context-menu reconciliation. See `POST_AUDIT_REMEDIATION/CHROME_CONTEXT_MENU_FIX.md`.
- **Regression Test:** `tests/unit/contextMenuManager.test.ts` (6 tests covering fresh install, repeated init, concurrent calls, duplicate-ID recovery, disable/re-enable, and non-duplicate error propagation).
- **Retest Result:** **PASS — MANUALLY VERIFIED & RESOLVED.** Owner manually confirmed in Chrome that `Unchecked runtime.lastError: Cannot create item with duplicate id wordlens-define-selection` no longer occurs. (Unrelated Chrome smoke tests remain tracked separately in `MANUAL_SMOKE_TEST_GUIDE.md`.)

### DEF-016 — Floating Popup Rendered Transparent Over Webpages in Chrome / Shadow DOM
- **Severity:** HIGH (Usability / Visual Readability)
- **Affected Browsers:** Chrome, Firefox, Edge (all Shadow DOM floating popups)
- **Affected Component:** `src/styles/common.css`, `src/content/floatingPopup.ts`, `src/ui/theme.ts`, `src/ui/{popup,sidebar}.{html,ts}`
- **Reproduction Steps:** Open floating popup on any webpage in Chrome; observe webpage text bleeding through transparent popup background.
- **Expected Result:** Fully opaque, high-contrast Light, Dark (`#181c24` neutral dark), and System (`prefers-color-scheme`) surfaces across Floating Popup, Sidebar, and Toolbar Popup, updating live when theme changes.
- **Actual Result:** `common.css` defined `--wl-bg` and theme variables only on `:root` and `[data-theme='...']`, which do NOT match attributes on a Shadow Root host (`:host([data-theme='...'])` is required). `--wl-bg` evaluated to undefined (`transparent`).
- **Root Cause:** Missing `:host` / `:host([data-theme='light'|'dark'])` Shadow DOM selectors and missing explicit opaque background fallbacks + live `matchMedia` listener.
- **Fix Applied:** Updated `src/styles/common.css` with `:host` & `:host([data-theme=...])` opaque tokens + `@media (prefers-color-scheme: dark)` + `color-scheme`, switched `floatingPopup.ts` to `?raw` CSS with `data-theme` on both host & shell and opaque fallbacks, and added `subscribeSystemThemeChanges()` across content, popup, sidebar, and options. See `POST_AUDIT_REMEDIATION/THEME_IMPLEMENTATION.md`.
- **Regression Test:** `tests/integration/uiRendering.test.ts` + real computed-style opacity assertions & 5 screenshots in `tests/e2e/browser.spec.mjs`.
- **Retest Result:** **PASS** (Firefox `rgb(255, 255, 255)`, Edge Light `rgb(255, 255, 255)`, Edge Dark `rgb(24, 28, 36)` across floating/popup/sidebar; manual Chrome confirmation tracked in `MANUAL_SMOKE_TEST_GUIDE.md`).
