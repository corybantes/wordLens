# WordLens Architecture

## 1. Overview

WordLens is a lightweight, privacy-conscious Manifest V3 browser extension for English dictionary lookups on webpages and supported PDF documents. It targets **Firefox** as the primary browser and supports **Google Chrome** and **Microsoft Edge** via reproducible browser-specific builds generated from a single TypeScript codebase.

Key architectural principles:
- **Zero UI framework overhead:** Pure TypeScript + Shadow DOM isolation for injected page UI (`~50 KB` of extension code + `4.45 MB` compressed offline WordNet 3.1 lexical database).
- **Provider-agnostic core:** UI components never talk to a specific dictionary provider; all online and offline sources normalize into a single `DictionaryEntry` domain model.
- **Offline-first resilience:** A complete 147,478-word / 117,791-synset WordNet 3.1 dataset is bundled inside the extension and indexed into IndexedDB locally using the browser's native `DecompressionStream('gzip')`, completely separate from the temporary online lookup cache.
- **Explicit-trigger-only privacy:** Highlighting text never triggers automatic lookups or transmits text externally.

---

## 2. Module Responsibilities

```text
src/
├── types/                  # Domain models, settings schema, message contracts
│   ├── dictionary.ts       # DictionaryEntry, DictionaryProvider, DictionaryError, OfflineDictionaryStatus
│   ├── settings.ts         # UserSettings, DEFAULT_SETTINGS, enums
│   └── messages.ts         # RuntimeRequestMessage, TabMessage, SidebarBroadcastMessage
├── core/                   # Browser-independent business logic
│   ├── textNormalizer.ts   # Normalization, punctuation trimming, phrase detection, validation
│   ├── sanitizer.ts        # Plain-text control-char stripping, HTTPS & audio URL allow-listing
│   ├── messageValidator.ts # Runtime validation of all extension messages & sender-origin guards
│   ├── cache.ts            # TTL + LRU persistent online cache & in-flight request deduplication
│   ├── settingsStore.ts    # Persisted settings with deep merge & corruption self-healing
│   └── dictionaryService.ts# Source routing (auto/online-first/fallback/offline-only) + cache + fallback
├── providers/              # Pluggable dictionary data sources
│   ├── freeDictionaryApi.ts# Primary online provider (api.dictionaryapi.dev)
│   ├── freeDictionaryCom.ts# Secondary online provider (freedictionaryapi.com)
│   ├── offlineDb.ts        # Sharded IndexedDB storage, integrity checks, bundle & JSON import
│   └── offlineWordNet.ts   # Offline provider + morphological stem fallback
├── platform/               # Cross-browser adapters
│   ├── browserApi.ts       # webextension-polyfill wrapper, gesture-safe sidebar & popup helpers
│   └── restrictedPages.ts  # Detects browser-restricted & PDF viewer URLs
├── background/
│   └── index.ts            # MV3 background event page (Firefox) / service worker (Chromium)
├── content/
│   ├── index.ts            # Content script coordinator (local selection listeners & message router)
│   ├── selectionIcon.ts    # Shadow DOM unobtrusive selection trigger icon
│   └── floatingPopup.ts    # Smart-positioned, accessible Shadow DOM definition popup
├── ui/
│   ├── theme.ts            # System/Light/Dark theme resolver
│   ├── definitionView.ts   # Shared XSS-safe DOM renderer (zero innerHTML)
│   ├── popup.html / .ts    # Toolbar popup UI
│   ├── sidebar.html / .ts  # Persistent browser sidebar UI
│   └── options.html / .ts  # Full settings, offline dictionary & cache management UI
└── styles/
    └── common.css          # Shared accessible light/dark stylesheet
```

---

## 3. Data Flow

```mermaid
flowchart LR
  User["User Explicit Action\n(Alt+Shift+D / Context Menu / Selection Icon / Manual Search)"]
  CS["Content Script\n(Shadow DOM Icon & Floating Popup)"]
  BG["Background Coordinator\n(Event Page / Service Worker)"]
  Norm["textNormalizer"]
  Svc["DictionaryService"]
  Cache["LookupCache\n(browser.storage.local)"]
  Online["Online Providers\n(dictionaryapi.dev / freedictionaryapi.com)"]
  Offline["OfflineWordNetProvider\n(Sharded IndexedDB)"]
  Panel["Sidebar / Toolbar Popup"]

  User --> CS
  User --> BG
  CS -- "LOOKUP_TEXT (validated)" --> BG
  BG --> Svc
  Svc --> Norm
  Svc --> Cache
  Cache -. "miss & online" .-> Online
  Online -. "error / offline / not found" .-> Offline
  Svc -. "offline-only or navigator.onLine=false" .-> Offline
  BG -- "CONTENT_SHOW_RESULT" --> CS
  BG -- "LAST_LOOKUP_UPDATED" --> Panel
```

---

## 4. Dictionary-Provider Abstraction

All providers implement `DictionaryProvider` (`src/types/dictionary.ts`):

```ts
export interface DictionaryProvider {
  readonly id: DictionaryProviderId;
  readonly name: string;
  readonly isOffline: boolean;
  lookup(word: string, options?: LookupOptions): Promise<DictionaryEntry>;
}
```

`DictionaryService` orchestrates lookups according to `settings.dictionarySource`:
- **`auto` (default):** Checks online lookup cache first; if `navigator.onLine` is false, queries the offline WordNet provider directly with **zero network calls**. Otherwise queries the selected online provider (with in-flight deduplication and 6-second timeout) and falls back to offline WordNet on network failure, timeout, rate limit, provider error, or online miss.
- **`online-first`:** Queries online provider first (ignoring `navigator.onLine` heuristics) and falls back to offline WordNet on failure/miss.
- **`online-with-fallback`:** Same resilience behavior as automatic with explicit online preference and local fallback.
- **`offline-only`:** Queries `OfflineWordNetProvider` exclusively and never touches the network or online cache.

---

## 5. Storage & Caching Separation

WordLens strictly separates temporary network caching from the permanent offline dictionary:

| Storage Layer | Engine | Purpose | Lifecycle |
|---|---|---|---|
| **User Settings** | `browser.storage.local` (`wordlens_settings_v1`) | Activation, display, presentation, and source preferences | Persisted until reset or uninstalled |
| **Online Lookup Cache** | `browser.storage.local` (`wordlens_lookup_cache_v1`) | Caches successful online lookups only; prevents duplicate requests | 7-day TTL, max 300 entries (LRU), user-clearable |
| **Last Lookup State** | `browser.storage.local` (`wordlens_last_lookup_v1`) | Synchronizes recent lookup result into Sidebar / Toolbar Popup | Overwritten on each lookup |
| **Offline WordNet DB** | `IndexedDB` (`wordlens_offline_dictionary_v1`) | Permanent 147,478-word / 117,791-synset lexical database | Sharded (`27` word shards + `24` synset chunks of 5,000), SHA-256 verified, updatable via JSON import |

Clearing the online lookup cache never affects the offline WordNet database.

---

## 6. Browser-Specific Adapters

| Capability | Firefox MV3 (`dist/firefox`) | Chrome & Edge MV3 (`dist/chrome`, `dist/edge`) |
|---|---|---|
| Background execution | `background.scripts: ["background.js"]` (event page) | `background.service_worker: "background.js"` |
| Sidebar API | `sidebar_action` manifest key + `browser.sidebarAction.open()` | `side_panel` manifest key + `sidePanel` permission + `chrome.sidePanel.open()` |
| Extension ID & AMO metadata | `browser_specific_settings.gecko` (`id`, `strict_min_version: "140.0"`, `data_collection_permissions`) | `minimum_chrome_version: "116"` |
| User-gesture preservation | Synchronous settings snapshot allows calling `sidebarAction.open()` / `sidePanel.open()` before any `await` inside `contextMenus.onClicked` and `commands.onCommand` | Same synchronous snapshot strategy |
| Promise API | Native `browser.*` via `webextension-polyfill` | Wrapped `chrome.*` via `webextension-polyfill` |

---

## 7. Extension Messaging Protocol

All runtime and tab messages are strongly typed in `src/types/messages.ts` and runtime-validated in `src/core/messageValidator.ts`:
- Malformed, unknown, or oversized messages are dropped safely.
- Privileged mutations (`UPDATE_SETTINGS`, `RESET_SETTINGS`, `GET_CACHE_STATS`, `CLEAR_CACHE`, `REBUILD_OFFLINE_DICT`, `IMPORT_OFFLINE_DICT`) enforce a strict sender-origin boundary (`isExtensionPageSender`) and reject any message originating from webpage content scripts.
