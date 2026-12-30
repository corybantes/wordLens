# WordLens Phase 1 — Independent Security Audit

**Audit Scope:** All source files in `src/`, build/packaging scripts in `scripts/`, generated browser manifests (`dist/{firefox,chrome,edge}/manifest.json`), built bundles, `package.json`, and `package-lock.json`.

---

## 1. Threat Model & Trust Boundaries

| Boundary | Untrusted Side | Trusted Side | Enforced Controls |
|---|---|---|---|
| **Webpage ↔ Content Script** | Host DOM, page JS, selected text, sensitive inputs | `src/content/*` (isolated JS world + Shadow DOM) | Isolated content-script world; Shadow DOM `:host { all: initial; }`; sensitive form fields (`password`, `email`, `tel`, `url`, `number`, `cc-*`, `one-time-code`) excluded; `textContent`-only DOM rendering; explicit user click/shortcut required before lookup. |
| **Content Script ↔ Background** | Messages originating from tabs running on arbitrary websites | `src/background/index.ts` | All incoming messages schema-validated (`validateRuntimeRequestMessage`), payload length capped (`<= 500` chars for lookups); privileged operations (`UPDATE_SETTINGS`, `RESET_SETTINGS`, `GET_CACHE_STATS`, `CLEAR_CACHE`, `REBUILD_OFFLINE_DICT`, `IMPORT_OFFLINE_DICT`) strictly reject any sender whose `id !== browser.runtime.id` or `url` does not start with `browser.runtime.getURL('')`. |
| **Online APIs ↔ Extension** | Third-party JSON responses, URLs, audio URLs, error strings | `src/providers/*`, `src/ui/definitionView.ts` | 6-second `AbortController` timeout; strict JSON parsing; `sanitizePlainText` control-char stripping & length caps; `sanitizeHttpsUrl` & `sanitizeAudioUrl` HTTPS-only allow-listing enforced at **both** provider normalization and UI render boundary (**DEF-013**); zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`. |
| **Local Storage / User Import ↔ IndexedDB** | User-supplied JSON pack or corrupted IndexedDB state | `src/providers/offlineDb.ts`, `src/core/settingsStore.ts` | 35 MB import size cap; strict `formatVersion === 1` schema check; atomic single-transaction IndexedDB replacement; SHA-256 hashing; full chunk-count integrity verification (**DEF-012**); `QuotaExceededError` handling; corrupted settings self-heal to defaults. |

---

## 2. Static & Dynamic Security Verification

| Check | Result | Evidence |
|---|---|---|
| `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `document.write` | **PASS (0 occurrences)** | Verified by `tests/integration/securityAudit.test.ts` across all `src/**/*.ts`. |
| `eval()` / `new Function()` / remote scripts | **PASS (0 occurrences)** | Enforced by ESLint (`no-eval`, `no-implied-eval`, `no-new-func`), `tests/integration/securityAudit.test.ts`, and `scripts/verify-manifests.mjs` on compiled `background.js` & `content.js`. |
| Strict MV3 CSP (`script-src 'self'; object-src 'self';`) | **PASS** | Verified in `dist/{firefox,chrome,edge}/manifest.json` (`verify:manifests`). No `unsafe-eval`, `wasm-unsafe-eval`, or `unsafe-inline`. |
| Phase 2 OCR / screenshot code absent | **PASS** | Zero `tesseract`, `ocr`, or `captureVisibleTab` references in `src/`, `package.json`, or built bundles. |
| XSS payload testing (word, phonetic, definition, example, synonym, error messages, direct URL bypass) | **PASS** | `tests/integration/uiRendering.test.ts` injects `<script>`, `<img onerror>`, `<svg onload>`, `<iframe>`, and `javascript:` URLs across all fields including error messages and direct render calls; confirms 0 executable elements and 0 unsafe links. |
| Secrets / local paths in release packages | **PASS** | Inspected all 21 archive entries in `.xpi`/`.zip`; zero API keys, credentials, source maps, or local user paths bundled. |
| Dependency vulnerabilities (`npm audit`) | **PASS (0 vulnerabilities)** | `0 low, 0 moderate, 0 high, 0 critical` across all 178 installed packages (`1` runtime dependency: `webextension-polyfill@0.12.0`). |
| Lifecycle install scripts (`package-lock.json`) | **PASS** | Only 1 optional macOS dev dependency (`fsevents@2.3.3`) has an install script; 0 runtime packages have install scripts. |

---

## 3. Security Findings & Remediation

1. **DEF-011 (LOW — Fixed):** Content script previously read selections from `email`, `tel`, and `url` inputs and did not check `autocomplete` tokens (`cc-number`, `one-time-code`, etc.). Hardened `src/content/index.ts` to read only `text`/`search` inputs and `<textarea>`, explicitly excluding sensitive types and `autocomplete` attributes.
2. **DEF-013 (LOW — Fixed):** `src/ui/definitionView.ts` previously relied solely on upstream provider URL sanitization. Added defense-in-depth `sanitizeHttpsUrl` and `sanitizeAudioUrl` checks directly at render time.

---

## 4. Residual Risks

1. **Broad content-script match pattern (`http://*/*`, `https://*/*`):** Required for the optional Selection Icon to work out of the box on webpages. Mitigated by isolated execution world, local-only selection checks (never transmitting passively), and strict background sender validation preventing content scripts from calling privileged actions.
2. **Third-party audio playback in Floating Popup:** When a user explicitly clicks "Listen" inside a webpage floating popup, the browser fetches the validated HTTPS Wikimedia/dictionary audio URL directly, which may be blocked by a host page's `media-src` CSP (now handled gracefully with `"Unavailable"` feedback) and exposes the user's IP to the audio host.
3. **Public online dictionary API availability/compromise:** Even if an upstream API were compromised to return malicious HTML or `javascript:` URLs, WordLens neutralizes all output via `textContent` and HTTPS URL allow-listing. Upstream availability loss is mitigated by automatic offline WordNet fallback.
