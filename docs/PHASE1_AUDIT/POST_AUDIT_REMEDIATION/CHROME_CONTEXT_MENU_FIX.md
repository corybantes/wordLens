# Task 1 — Chrome Duplicate Context Menu Error Investigation & Fix

## 1. Observed Error
During manual unpacked Chrome installation (`dist/chrome/`), Chrome's Extensions Errors panel displayed:

> `Unchecked runtime.lastError: Cannot create item with duplicate id wordlens-define-selection`

---

## 2. Root Cause Investigation

Direct inspection of `src/background/index.ts` and `node_modules/webextension-polyfill/dist/browser-polyfill.js` (lines 206–212) identified **three compounding root causes**:

1. **Concurrent Unserialized Initialization Race:**
   - On Chrome install, extension reload, or startup, top-level `void syncSettingsSnapshot()` executed immediately **in parallel** with `browser.runtime.onInstalled` (and `browser.runtime.onStartup` / `browser.storage.onChanged` / `UPDATE_SETTINGS`).
   - Because `syncContextMenu()` had no serialization mutex, two overlapping calls ran `await browser.contextMenus.removeAll()` concurrently, both resolved, and then **both** immediately called `browser.contextMenus.create({ id: 'wordlens-define-selection', ... })` back-to-back.
2. **Unchecked Callback `runtime.lastError` in `webextension-polyfill`:**
   - Per the WebExtensions specification, `contextMenus.create()` returns the menu ID synchronously (`string | number`) rather than a `Promise`. Consequently, `webextension-polyfill` wraps `contextMenus.remove` and `contextMenus.removeAll` as Promises, but **does NOT wrap `contextMenus.create`**—passing it directly to `chrome.contextMenus.create(props, callback)`.
   - Calling `browser.contextMenus.create(props)` without a callback inside a `try { ... } catch {}` block did not catch Chrome's asynchronous `chrome.runtime.lastError`, causing Chrome to report `Unchecked runtime.lastError`.
3. **Unnecessary Menu Teardown on Every MV3 Service-Worker Wake-Up:**
   - Chrome MV3 persists registered context menus across service-worker idle restarts. Calling `removeAll()` + `create()` on every top-level service-worker wake-up was unnecessary and increased race probability.

---

## 3. Idempotent Fix Implemented

Created a dedicated, unit-testable module `src/background/contextMenuManager.ts` (`ContextMenuManager`) and wired it into `src/background/index.ts`:

1. **Single Promise Queue Serialization (`this.queue`):** All `sync(shouldExist)` calls execute strictly sequentially; concurrent calls from `onInstalled`, `onStartup`, `UPDATE_SETTINGS`, `RESET_SETTINGS`, and `storage.onChanged` can never interleave.
2. **In-Place `update()` First:** When `shouldExist === true`, `ContextMenuManager` calls `contextMenus.update('wordlens-define-selection', { title, contexts })` first. If the item already exists (browser restart, reload, repeated sync), it updates cleanly in-place with zero duplicate-ID error and zero flicker.
3. **Callback-Checked `create()` with Targeted Duplicate Recovery:** Only if `update()` fails with a "not found" error does `ContextMenuManager` call `contextMenus.create(props, callback)` and explicitly inspect `chrome.runtime.lastError` / `browser.runtime.lastError` inside the callback.
   - If a duplicate-ID race still occurs externally during a reload, it deterministically removes the stale ID and retries `create()` once.
   - **Unrelated real errors are NOT swallowed:** any non-duplicate error is logged via `console.error` and rejected/propagated cleanly.
4. **Clean MV3 Service-Worker Lifecycle Separation:**
   - Top-level wake-up calls `hydrateSettingsSnapshot()` only (hydrates `cachedSettings` without touching context menus).
   - `onInstalled`, `onStartup`, `UPDATE_SETTINGS`, `RESET_SETTINGS`, and `storage.onChanged` (only when `enabled` or `activations.contextMenu` actually flips) reconcile through `contextMenuManager.sync(...)`.

---

## 4. Regression Tests Added

Added `tests/unit/contextMenuManager.test.ts` (6 tests, all **PASS**):
1. Fresh installation creates the menu item (`action: 'created'`).
2. Repeated initialization / startup / worker restart updates in-place without calling `create()` (`action: 'updated'`, `create` count = `0`).
3. Concurrent overlapping `Promise.all([sync(true), sync(true), sync(true)])` serializes cleanly (`['created', 'updated', 'updated']`, `create` count = `1`, zero errors).
4. Reload duplicate-ID `runtime.lastError` deterministically removes and recreates once (`action: 'recreated'`).
5. Disabling removes item cleanly (`'removed'`), repeated disable is `'noop'`, re-enabling recreates (`'created'`).
6. Non-duplicate fatal errors reject and invoke the error handler (never silently hidden).

---

## 5. Manual Verification Status

- **Manually confirmed resolved by project owner (Chrome):** The duplicate context-menu ID error (`Unchecked runtime.lastError: Cannot create item with duplicate id wordlens-define-selection`) no longer occurs.
- Defect **DEF-015** is marked **MANUALLY VERIFIED & RESOLVED**. Unrelated Chrome smoke tests remain tracked independently in `MANUAL_SMOKE_TEST_GUIDE.md`.
