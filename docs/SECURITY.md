# WordLens Security & Privacy Architecture

## 1. Permission Justification (Least Privilege)

WordLens requests only the minimum permissions required for Phase 1 functionality:

| Permission / Key | Scope | Target Browsers | Justification |
|---|---|---|---|
| `activeTab` | Temporary active tab access on explicit user gesture | Firefox, Chrome, Edge | Allows keyboard shortcut fallback (`scripting.executeScript`) on tabs opened prior to installation without requiring broad `<all_urls>` host permissions. |
| `contextMenus` | Browser right-click menu | Firefox, Chrome, Edge | Registers the configurable `"Define selection"` context menu item (also works in Firefox's built-in PDF.js viewer via `info.selectionText`). |
| `scripting` | Programmatic selection retrieval | Firefox, Chrome, Edge | Reads active selection via `activeTab` when keyboard shortcut is triggered on a tab without an active content script. |
| `storage` | `browser.storage.local` | Firefox, Chrome, Edge | Persists user preferences, online lookup cache (7-day TTL), and recent lookup state locally. |
| `sidePanel` | Extension side panel | Chrome, Edge only | Enables the optional persistent sidebar presentation mode in Chromium browsers (Firefox uses the manifest `sidebar_action` key with no extra permission). |
| `host_permissions` | `https://api.dictionaryapi.dev/*`, `https://freedictionaryapi.com/*` | Firefox, Chrome, Edge | Strictly limited to the two configured free dictionary API origins for reliable MV3 `fetch()` requests. No wildcard host permissions. |
| `content_scripts` | `http://*/*`, `https://*/*` (`document_idle`) | Firefox, Chrome, Edge | Powers the optional Selection Icon and Floating Popup on ordinary webpages. Does **not** inject into `file://`, `about:*`, `chrome://*`, or extension stores. |

### Explicitly Excluded Permissions
WordLens **never** requests: `history`, `tabs`, `bookmarks`, `cookies`, `webRequest`, `<all_urls>`, `clipboardRead`, `desktopCapture`, `tabCapture`, `downloads`, or `nativeMessaging`.

---

## 2. Privacy Statement & External Data Flows

- **No passive monitoring:** Highlighting text on a webpage never initiates network traffic or transmits selected text. The selection icon evaluates selection eligibility strictly locally in the page DOM.
- **Explicit user lookup only:** Selected text is sent externally **only** when:
  1. The user explicitly triggers a lookup (keyboard shortcut, right-click `"Define selection"`, clicking the selection icon, or submitting the search box), **AND**
  2. The user's dictionary source mode permits online lookups (i.e., not `offline-only`), **AND**
  3. The lookup is not already satisfied by the local online cache.
- **Minimal payload:** Only the normalized English word or short phrase (max 80 characters / 5 words) is sent in a `GET` request over HTTPS to the configured dictionary API (`api.dictionaryapi.dev` or `freedictionaryapi.com`). WordLens **never** sends page URLs, referrer headers, surrounding paragraph text, entire webpages, PDFs, screenshots, cookies, or user identifiers.
- **Zero-network offline mode:** When `dictionarySource` is set to `offline-only` (or when the browser is offline in `auto` mode), WordLens resolves words strictly against the local IndexedDB WordNet 3.1 database and makes **zero** external network requests.
- **No analytics, telemetry, or accounts:** WordLens collects no usage metrics, crash reports, or personal data (`browser_specific_settings.gecko.data_collection_permissions.required: ["none"]`).
- **Honest privacy disclosure:** Because online lookups contact third-party public APIs (`dictionaryapi.dev` or `freedictionaryapi.com`), those servers observe the client's IP address and the queried word under their own operational policies. Users requiring complete network isolation should select **Offline-only** mode in Settings.

---

## 3. Threat Model & Defenses

| Threat | Mitigation Implemented |
|---|---|
| **XSS from malicious/compromised dictionary API** | Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write` anywhere in the codebase (enforced by automated test `tests/integration/securityAudit.test.ts`). Every rendered field uses `document.createElement` and `textContent`. |
| **Malicious URLs in API responses (`javascript:`, `data:`)** | `src/core/sanitizer.ts` enforces strict `https://` allow-listing (`sanitizeHttpsUrl`, `sanitizeAudioUrl`) and rejects credentials, non-HTTPS protocols, and non-audio extensions. |
| **Compromised webpage spoofing privileged extension messages** | `src/core/messageValidator.ts` validates all message schemas at runtime and rejects privileged mutations (`UPDATE_SETTINGS`, `RESET_SETTINGS`, `CLEAR_CACHE`, `REBUILD_OFFLINE_DICT`, `IMPORT_OFFLINE_DICT`) unless `sender.id === browser.runtime.id` and `sender.url` starts with the extension's own origin (`moz-extension://` / `chrome-extension://`). |
| **Password field / sensitive input leakage** | Content script explicitly ignores selections inside `<input type="password">` elements. |
| **Dynamic code execution / remote scripts** | Strict MV3 CSP: `script-src 'self'; object-src 'self';`. ESLint forbids `eval`, `implied-eval`, and `new Function`. Automated build verification scans compiled `background.js` and `content.js`. |
| **Hanging network requests / DoS** | All online `fetch()` calls enforce a 6-second `AbortController` timeout and deduplicate concurrent identical requests. |
| **Corrupted or oversized offline dictionary imports** | JSON imports are capped at 35 MB, validated structurally (`formatVersion === 1`, non-empty `synsets` and `words`), SHA-256 hashed, and written atomically in a single IndexedDB transaction. |
| **Vulnerable dependencies** | Minimal runtime footprint (`webextension-polyfill` only). `npm audit` verified at **0 vulnerabilities** across all production and development dependencies. |
