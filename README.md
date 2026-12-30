# WordLens

**WordLens** is a lightweight, privacy-conscious, cross-browser English dictionary extension built with TypeScript and Manifest V3. It works both **online and offline** right out of the box—combining free keyless Wiktionary APIs with a bundled, locally indexed **147,478-word WordNet 3.1** offline lexical database.

---

## Features

- **Three independently configurable activation methods** (never triggers automatically on highlight):
  - **Keyboard shortcut:** `Alt+Shift+D` (customizable in browser extension shortcut settings)
  - **Context menu:** Right-click `"Define selection"` (works on webpages and in Firefox's built-in PDF viewer)
  - **Selection icon:** Unobtrusive Shadow DOM dictionary button near selected words/phrases
- **Three configurable presentation modes:**
  - **Floating popup** (default): Viewport-aware Shadow DOM popup that avoids obstructing selected text, supports scroll/resize, `Escape` dismissal, and light/dark themes
  - **Extension sidebar:** Persistent Firefox `sidebar_action` / Chrome & Edge `sidePanel`
  - **Toolbar popup:** Compact search & recent-lookup panel with quick pause/resume toggle
- **Online + Offline Dictionary Engine:**
  - **Online providers:** Free Dictionary API (`dictionaryapi.dev`, default) and `FreeDictionaryAPI.com` (optional) with IPA phonetics, HTTPS pronunciation audio, examples, synonyms, and license attribution
  - **Offline dictionary (Phase 1 bundled):** Complete frequency-ranked WordNet 3.1 dataset (**147,478 words & phrases**, **117,791 synsets**, `4.54 MB` gzipped) indexed into sharded IndexedDB with SHA-256 verification, regular + irregular + possessive morphological fallback (`stories` → `story`, `ran` → `run`, `children` → `child`, `mother's` → `mother`), and JSON pack updates without reinstalling
  - **Source strategies:** Automatic, Online-first, Online with offline fallback, and strict zero-network **Offline-only** mode
- **Local Caching:** 7-day TTL, 300-entry LRU cache for successful online lookups with in-flight request deduplication (separate from the permanent offline WordNet dataset)
- **Privacy & Security First:** Least-privilege MV3 permissions, zero browsing history/telemetry, zero `innerHTML` sinks, runtime-validated messaging with sender-origin guards, and `0` npm audit vulnerabilities

---

## Supported Browsers

| Browser | Status | Build Output | Package |
|---|---|---|---|
| **Mozilla Firefox** (140+, primary target) | Supported & Verified | `dist/firefox/` | `artifacts/wordlens-firefox-v1.0.0.xpi` |
| **Google Chrome** (116+) | Supported & Verified | `dist/chrome/` | `artifacts/wordlens-chrome-v1.0.0.zip` |
| **Microsoft Edge** (116+) | Supported & Verified | `dist/edge/` | `artifacts/wordlens-edge-v1.0.0.zip` |

---

## Quick Start & Development Setup

### Prerequisites
- Node.js 20+ (developed and tested on Node `v24.11.1`)
- npm 10+

### Install & Build
```bash
npm install
npm run dict:build        # Compiles WordNet 3.1 -> public/data/wordnet-dict.json.gz (4.45 MB)
npm run icons:generate    # Generates extension SVG & PNG icons
npm run build:all         # Builds dist/firefox, dist/chrome, and dist/edge
npm run verify:manifests  # Validates MV3 manifests, permissions, CSP, and assets
npm run package           # Produces reproducible .xpi and .zip release artifacts
```

### Load Locally in Firefox
1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on…**
3. Select `dist/firefox/manifest.json`

### Load Locally in Chrome or Edge
1. Open `chrome://extensions/` (or `edge://extensions/`)
2. Enable **Developer mode**
3. Click **Load unpacked** and select `dist/chrome/` (or `dist/edge/`)

---

## Commands

| Command | Description |
|---|---|
| `npm run dict:build` | Compile bundled WordNet 3.1 offline dictionary (`public/data/wordnet-dict.json.gz`) |
| `npm run icons:generate` | Generate vector & raster PNG extension icons (`public/icons/`) |
| `npm run build:firefox` / `build:chrome` / `build:edge` / `build:all` | Build browser-specific MV3 extensions |
| `npm run verify:manifests` | Verify least-privilege permissions, strict CSP, and required files |
| `npm run package` | Create `.xpi` and `.zip` packages in `artifacts/` |
| `npm run typecheck` | Run strict TypeScript checking (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across `src/`, `tests/`, and `scripts/` |
| `npm test` | Run unit, integration, offline IndexedDB, and security tests (Vitest) |
| `npm run test:e2e` | Run automated real-browser E2E tests across Firefox, Chrome, and Edge |

---

## Documentation Index

- [AGENTS.md](AGENTS.md) — Primary project handover & AI-agent memory document
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System design, data flow, storage, and cross-browser adapters
- [docs/TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md) — Engineering decisions, alternatives, and trade-offs
- [docs/DICTIONARY_PROVIDERS.md](docs/DICTIONARY_PROVIDERS.md) — Online & offline provider evaluation, quotas, licensing, and updates
- [docs/SECURITY.md](docs/SECURITY.md) — Permissions, threat model, privacy statement, and defenses
- [docs/PDF_COMPATIBILITY.md](docs/PDF_COMPATIBILITY.md) — Firefox PDF.js & Chromium PDF compatibility matrix
- [docs/TESTING.md](docs/TESTING.md) — Test strategy, commands, coverage, and real-browser results
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Firefox AMO, Chrome Web Store, and Edge Add-ons deployment steps
- [docs/ROADMAP.md](docs/ROADMAP.md) — Completed Phase 1 scope and deferred Phase 2 OCR roadmap
- [docs/PHASE2_OCR_PROPOSAL.md](docs/PHASE2_OCR_PROPOSAL.md) — Architectural design for Phase 2 OCR (not implemented; requires written approval)
- [docs/PHASE1_AUDIT/FINAL_RECOMMENDATION.md](docs/PHASE1_AUDIT/FINAL_RECOMMENDATION.md) — Independent Phase 1 QA, architecture, security, licensing, privacy, and release audit reports
- [docs/PHASE1_AUDIT/POST_AUDIT_REMEDIATION/](docs/PHASE1_AUDIT/POST_AUDIT_REMEDIATION/) — Chrome context-menu fix, opaque Light/Dark/System themes, MIT license, free distribution plan, manual smoke-test checklist, and visual screenshots
- [LICENSE](LICENSE) — MIT License (WordLens original code)
- [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) — Third-party software & lexical dataset license notices (MPL-2.0, WordNet, Wiktionary)

---

## Licensing

- **WordLens Original Code:** Licensed under the **MIT License** (`Copyright (c) 2026 corybantes`, see [LICENSE](LICENSE)). This allows free use, modification, distribution, and commercial reuse provided the copyright and license notices are retained.
- **Third-Party Components & Lexical Data (NOT relicensed under MIT):**
  - `webextension-polyfill` (`0.12.0`): **Mozilla Public License 2.0 (MPL-2.0)** — source available at https://github.com/mozilla/webextension-polyfill.
  - Bundled offline **WordNet 3.1** lexical database: **Princeton WordNet 3.0/3.1 License** (see `public/data/WORDNET_LICENSE.txt`).
  - Remote online definitions (`dictionaryapi.dev`, `freedictionaryapi.com`) & pronunciation audio: **Wiktionary CC BY-SA 3.0 / 4.0** and **Wikimedia Commons** free licenses.
  - Full notices are bundled inside every release package in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).

---

## Known Limitations

- **Built-in PDF viewers (Firefox PDF.js, Chrome/Edge PDF viewer):** Browser security policies intentionally block extension content scripts inside native PDF viewers (e.g., Mozilla Bug 1454760). Therefore, the selection icon and floating popup cannot inject into PDF pages; use right-click **"Define selection"** (which WordLens automatically routes to the **Sidebar / Toolbar Popup**) or type into the Sidebar/Popup search box.
- **Browser-restricted pages:** `about:*`, `chrome://*`, `edge://*`, and add-on stores disallow content scripts; WordLens falls back cleanly to the Sidebar or Toolbar Popup.
- **Offline phonetics & audio:** The bundled WordNet 3.1 database provides definitions, parts of speech, usage examples, and synonyms offline, but does not contain IPA phonetics or pronunciation audio (available via online Wiktionary APIs).
- **Non-selectable text / images (OCR):** Deferred to Phase 2 pending explicit project-owner approval.
