# WordLens Testing Guide & Results

## 1. Test Strategy

WordLens uses a layered testing strategy so core dictionary logic, offline IndexedDB persistence, security boundaries, and real browser extension behavior are verified deterministically without relying on live external API availability:

1. **Static Analysis & Manifest Auditing:** TypeScript strict mode (`tsc --noEmit`), ESLint (`no-eval`, `no-explicit-any`, `no-implied-eval`), `scripts/verify-manifests.mjs`, and `npm audit`.
2. **Unit Tests (Vitest + jsdom):** Pure logic tests with mocked `fetch` and in-memory storage adapters.
3. **Integration & Offline Lifecycle Tests (Vitest + `fake-indexeddb` + real compiled WordNet 3.1 bundle):** Exercises the real `4.45 MB` gzipped `wordnet-dict.json.gz` dataset (`147,478` words) end-to-end, including corruption detection, rebuild recovery, JSON pack updates, and `QuotaExceededError` simulation.
4. **Security Audit Tests (Vitest):** Static source scan for unsafe HTML sinks / dynamic code execution / unauthorized Phase 2 OCR imports, plus runtime XSS payload neutralization tests.
5. **Real Browser E2E Tests (`tests/e2e/browser.spec.mjs`):** Loads actual built extensions into installed desktop **Mozilla Firefox** (via WebDriver BiDi `webExtension.install`) and **Microsoft Edge / Chrome** (via Playwright persistent context) against a local HTTP fixture server serving HTML and a valid PDF document.

---

## 2. Test Commands

```bash
npm run typecheck         # TypeScript strict type checking
npm run lint              # ESLint across src/, tests/, scripts/
npm test                  # All unit, integration, offline, and security tests (Vitest)
npm run build:all         # Build dist/firefox, dist/chrome, dist/edge
npm run verify:manifests  # Validate manifests, permissions, CSP, and bundled assets
npm run package           # Build .xpi / .zip release artifacts
npm run test:e2e          # Run real desktop browser E2E verification
npm audit                 # Verify dependency vulnerability status
```

---

## 3. Executed Test Results

### Environment
- OS: Windows
- Node.js: `v24.11.1`, npm: `11.6.2`
- Installed Browsers:
  - Mozilla Firefox: `152.0.6`
  - Microsoft Edge: `159.0.4402.78`
  - Google Chrome: `159.0.8154.113`

### Automated Unit, Integration & Security Suite (`npm run test:coverage`)
- **Result:** **12 test files passed, 57 tests passed, 0 failed** (`vitest v5.1.2`, V8 coverage: **80.26% lines**, **79.72% statements**, **78.57% functions**, **69.32% branches**).
- See [docs/PHASE1_AUDIT/QA_RESULTS.md](PHASE1_AUDIT/QA_RESULTS.md) for the complete post-audit verification matrix and performance benchmarks.
- Coverage breakdown:
  - `tests/unit/textNormalizer.test.ts` (8 tests): single words, punctuation trimming, hyphens/smart apostrophes, phrases, loanwords, empty/long/paragraph/URL/code/non-Latin rejection, selection-icon filter.
  - `tests/unit/sanitizer.test.ts` (4 tests): control char stripping, length clamping, HTTPS URL & audio URL allow-listing.
  - `tests/unit/messageValidator.test.ts` (5 tests): runtime message schemas, settings patch sanitization, sender-origin boundary enforcement.
  - `tests/unit/cache.test.ts` (6 tests): cache hit/origin tagging, offline exclusion, TTL expiration, LRU eviction, in-flight deduplication, clear/stats.
  - `tests/unit/settingsStore.test.ts` (4 tests): defaults, nested patch persistence, corrupted storage recovery, reset.
  - `tests/unit/providers.test.ts` (3 tests): `FreeDictionaryApiProvider` & `FreeDictionaryComProvider` normalization, 404/429/503/malformed JSON/timeout handling.
  - `tests/unit/dictionaryService.test.ts` (5 tests): online+cache flow, offline auto skip-network, online-to-offline fallback, zero-network `offline-only`, paused state.
  - `tests/unit/restrictedPages.test.ts` (3 tests): ordinary HTTP/HTTPS vs PDFs vs restricted internal/store pages.
  - `tests/unit/positioning.test.ts` (4 tests): floating popup below/above flipping and viewport clamping; selection icon bounds.
  - `tests/integration/offlineLifecycle.test.ts` (4 tests): real `147,478`-word WordNet 3.1 IndexedDB install (`939 ms`), word/phrase/inflection lookup (`ephemeral`, `ice cream`, `stories` → `story`, `walked` → `walk`), corruption detection + rebuild recovery, JSON pack update without reinstall, and `QuotaExceededError` handling.
  - `tests/integration/uiRendering.test.ts` (3 tests): XSS neutralization (`<script>`, `<img onerror>`, `javascript:` URLs), loading/expand/synonym/rate-limit rendering, Shadow DOM popup & selection icon light/dark themes.
  - `tests/integration/securityAudit.test.ts` (3 tests): zero `innerHTML`/`eval`/`new Function`/OCR references, minimal runtime dependencies, least-privilege manifests & strict CSP.

### Real Browser E2E Suite (`npm run test:e2e`)
- **Mozilla Firefox `152.0.6` (`dist/firefox`):** **PASSED**
  - Temporary add-on installed (`wordlens@wordlens.dev`) via WebDriver BiDi.
  - Content script injected cleanly; selection icon appeared on `"ephemeral"` without auto-opening popup.
  - Clicking selection icon rendered floating popup definition for `"ephemeral"`.
  - `Escape` key dismissed floating popup.
  - Long paragraph rejected by selection icon.
  - Dynamically injected DOM word (`"ubiquitous"`) defined.
  - Multi-word phrase (`"ice cream"`) defined.
  - Built-in PDF.js viewer tested on `sample.pdf` (`hasPdfViewer: true`, `textLayerCount: 2`, `wordlensDomPresent: false`), empirically confirming Firefox's PDF.js content-script restriction.
- **Microsoft Edge `159.0.4402.78` (`dist/edge`, Chromium 159):** **PASSED**
  - Unpacked extension loaded (`aappdpmmaoahcfbjjglbbjfakpbhojci`).
  - Selection icon + floating popup (`"ephemeral"`), `Escape` dismissal, long paragraph rejection, dynamic DOM (`"ubiquitous"`).
  - `options.html` verified `147,478` indexed offline words, switched to `offline-only` + `dark` theme, verified persistence across reload.
  - `popup.html` offline phrase lookup (`"ice cream"`, `Offline` badge verified).
  - `sidebar.html` offline inflection lookup (`"stories"` → `"story"`).
  - Built-in PDF viewer checked (`pdfContentScriptInjected: false`).
- **Google Chrome `159.0.8154.113` (`dist/chrome`):**
  - Branded Chrome 137+ disables the `--load-extension` CLI flag on stable branded builds; automated Chromium MV3 runtime verification was performed on Microsoft Edge 159 (same Chromium 159 engine), and `dist/chrome` passed `npm run verify:manifests`. Manual verification is supported via `chrome://extensions/` → Developer mode → **Load unpacked** → `dist/chrome`.

### Security & Static Quality Gates
- `npm run typecheck`: **0 errors**
- `npm run lint`: **0 errors, 0 warnings**
- `npm run verify:manifests`: **firefox, chrome, edge OK**
- `npm audit`: **0 vulnerabilities** (0 low, 0 moderate, 0 high, 0 critical)

---

## 4. Manual Verification Checklist (Interactive Features)

Because headless browser automation cannot natively click OS context-menu items or browser toolbar chrome, verify these interactive gestures manually after loading `dist/firefox/manifest.json` in `about:debugging`:
1. Right-click a selected word on a webpage → click **"Define selection"** → confirm floating popup opens (or sidebar/popup when configured in Settings).
2. Open `tests/e2e/sample.pdf` in Firefox → highlight `"ephemeral"` → right-click **"Define selection"** → confirm **WordLens Sidebar** opens automatically with the definition and PDF fallback notice.
3. Highlight a word on a webpage → press **`Alt+Shift+D`** → confirm lookup triggers (and test toggling keyboard activation off in Settings).
4. Disable internet / enable Airplane mode → trigger a lookup → confirm instant offline WordNet definition with fallback banner.
5. In Settings, click **Update from JSON Pack…** or **Verify / Rebuild Bundled Dictionary** and **Clear Online Lookup Cache** → confirm status updates cleanly.
