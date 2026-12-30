# WordLens Phase 1 — Comprehensive QA Test Plan

## 1. Objectives
Independently verify every Phase 1 functional, compatibility, offline-resilience, accessibility, performance, security, licensing, and release-packaging requirement against the actual source code and built browser extensions.

## 2. Scope & Test Areas

| Area | Verification Method | Key Cases |
|---|---|---|
| **Build & Static Gates** | Automated CLI | `npm ci`, `format:check`, `typecheck`, `lint`, `test`, `test:coverage`, `build:all`, `verify:manifests`, `package`, `npm audit` |
| **Text Selection & Normalization** | Unit + E2E | Single words, capitalization, phrases (up to 5 words / 80 chars), repeated whitespace, smart/straight apostrophes, hyphens, Unicode/accented loanwords, empty, paragraphs, URLs, emails, code, numbers, non-Latin scripts, sensitive fields (`password`, `email`, `tel`, `cc-*`) |
| **Activation Methods** | Unit + Integration + Real Browser | Keyboard (`Alt+Shift+D`), Context menu (`"Define selection"`), Selection icon (explicit click only); independent enable/disable isolation; restricted pages & PDFs |
| **Presentation Modes** | Unit + Integration + Real Browser | Floating popup (default, above/below flip, viewport clamp, scroll/resize, Escape, outside click, focus restore, Shadow DOM isolation, light/dark), Sidebar (Firefox `sidebar_action`, Chromium `sidePanel`, live settings sync), Toolbar popup (manual search, validation, pause/resume, offline lookup) |
| **Dictionary & WordNet Quality** | Direct Dataset Audit + Unit + Integration | Provider switching, timeout, 404/429/5xx, malformed JSON, duplicate suppression, attribution, cache TTL/LRU/in-flight dedupe/clear-race; WordNet frequency ordering, multi-POS coverage (`run`, `better`, `bank`, `story`, `set`, `light`), phrases (`ice cream`, `mother-in-law`, `well-being`), regular & irregular morphology (`stories`, `running`, `ran`, `went`, `children`, `geese`, `mice`, `mother's`), interrupted install, corruption, quota exhaustion, JSON pack update |
| **Settings & Persistence** | Unit + Integration + Real Browser | All controls, restart persistence, corrupted/missing storage recovery, schema version migration |
| **Performance & Accessibility** | Measured Benchmarks + DOM Audit | Offline DB install ms, single/repeated lookup ms, IndexedDB size, bundle sizes; ARIA roles/labels, keyboard nav, focus management & restoration, `prefers-reduced-motion`, contrast |
| **Real Browser & PDF Verification** | Automated E2E + Manual Procedure | Firefox 152 (WebDriver BiDi + PDF.js + computed opaque background), Microsoft Edge 159 (Playwright + light/dark computed backgrounds + 5 PNG screenshots), Google Chrome 159 (manual unpacked verification tracked in `POST_AUDIT_REMEDIATION/MANUAL_SMOKE_TEST_GUIDE.md`) |
| **Context Menu Idempotency & Theme Opacity** | Unit + Integration + Real Browser | Repeated/concurrent context-menu sync, Chrome `runtime.lastError` duplicate-ID recovery, non-duplicate error propagation, Shadow DOM `:host([data-theme=...])` opacity, live `prefers-color-scheme` sync |
| **Security, Privacy & Licensing** | Static Audit + XSS Tests + License Inspection | Zero `innerHTML`/`eval`/OCR, XSS payloads in all fields including error messages, sender-origin validation, URL/audio allow-listing, lockfile integrity, MIT `LICENSE` + MPL-2.0 / WordNet / Wiktionary / Wikimedia notices |
