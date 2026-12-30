# WordLens Phase 1 — Privacy Audit

## 1. Verified Data Flows (Inspected Against Source Code)

| Data Item | Collected / Stored Locally? | Transmitted Externally? | Exact Mechanism & Code Reference |
|---|---|---|---|
| **Highlighted webpage text (passive)** | No | **Never** | `src/content/index.ts` evaluates `isEligibleForSelectionIcon()` strictly in local memory. Zero network calls or storage writes occur on text selection. |
| **Explicitly looked-up word / short phrase (Online / Auto mode)** | Temporarily cached in `browser.storage.local` (`wordlens_lookup_cache_v1`, 7-day TTL, max 300 entries) and `wordlens_last_lookup_v1` (last 1 lookup only) | **Yes — ONLY on explicit user action** when not in `offline-only` mode and not already cached | Sent via HTTPS `GET` to user-selected provider (`https://api.dictionaryapi.dev/api/v2/entries/en/{word}` or `https://freedictionaryapi.com/api/v1/entries/en/{word}`). Normalized to max 80 chars / 5 words. |
| **Explicitly looked-up word (Offline-only mode or browser offline in Auto mode)** | `wordlens_last_lookup_v1` (local only) | **Never (0 external requests)** | Queried strictly against local IndexedDB (`wordlens_offline_dictionary_v1`) in `src/providers/offlineDb.ts`. |
| **Pronunciation audio click** | Not stored | **Yes — ONLY when user clicks "Listen"** | Browser requests validated `https://` audio file from Wikimedia Commons / dictionary media host. |
| **Page URL, page title, full page text, PDF contents, screenshots** | Never stored | **Never transmitted** | `tab.url` is inspected strictly in local memory (`classifyTabUrl`) to detect restricted/PDF pages and is never stored or transmitted. |
| **Browsing history, cookies, accounts, analytics, telemetry** | **None** | **None** | No `history`/`cookies`/`tabs` permissions; zero analytics or telemetry code anywhere in repository. |
| **User preferences** | Local `browser.storage.local` (`wordlens_settings_v1`) | **Never** | Stored locally via `src/core/settingsStore.ts` (including Light/Dark/System theme preference; never samples or transmits webpage background colors). |

---

## 2. Privacy Accuracy Check & Store Disclosure Guidance

- **No over-claiming:** WordLens **must NOT** claim "data never leaves your device" unconditionally, because default `auto` mode sends explicitly looked-up English words to a third-party Wiktionary API (`dictionaryapi.dev` or `freedictionaryapi.com`), which inherently reveals the requester's IP address and looked-up word to that third-party server.
- **Offline-only guarantee:** In **Offline-only** mode, zero external network requests are ever made by WordLens.
- **Firefox AMO `data_collection_permissions` advisory:**
  - `dist/firefox/manifest.json` currently declares `data_collection_permissions: { required: ["none"] }` because WordLens collects no developer telemetry, analytics, or browsing history.
  - **Owner notice for AMO submission:** Mozilla's AMO privacy reviewers distinguish between developer telemetry and user-requested third-party web lookups. During AMO submission, clearly explain in the Reviewer Notes & Privacy Policy that WordLens collects zero data itself, while online mode sends only explicitly looked-up English words to the user-selected dictionary API (and Offline-only mode makes zero network requests). If an AMO reviewer requests declaring `searchTerms` as optional/required in `data_collection_permissions`, update `scripts/build-manifests.mjs` accordingly before listing.

---

## 3. Ready-to-Publish User-Facing Privacy Disclosure

> **WordLens Privacy Policy (Summary)**  
> WordLens does not require an account, does not collect browsing history, does not include analytics or telemetry, and never monitors or transmits text when you highlight words on a page.  
> - **Online / Automatic Mode:** Only when you explicitly trigger a definition lookup (via keyboard shortcut, right-click menu, clicking the selection icon, or typing in WordLens), the normalized word or short phrase (up to 5 words / 80 characters) is sent over HTTPS to your chosen free dictionary provider (`dictionaryapi.dev` or `freedictionaryapi.com`). That external server receives the queried word and your IP address as part of standard HTTPS requests. Page URLs and surrounding page content are never sent.  
> - **Offline-Only Mode:** WordLens resolves words exclusively against the bundled local WordNet 3.1 database stored in your browser's IndexedDB and makes zero external network requests.  
> - **Local Storage:** Your settings, the last looked-up entry, and a temporary 7-day online lookup cache (up to 300 entries, clearable anytime in Settings) are stored locally in your browser and never synced to WordLens servers.
