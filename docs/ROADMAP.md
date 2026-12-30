# WordLens Product Roadmap

## Completed — Phase 1 (Delivered)

- [x] Cross-browser Manifest V3 TypeScript architecture (`dist/firefox`, `dist/chrome`, `dist/edge`).
- [x] English text normalization, punctuation handling, phrase detection (up to 5 words / 80 chars), and unsafe/code/URL rejection.
- [x] All three independently configurable activation methods:
  - Keyboard shortcut (`Alt+Shift+D`, customizable in browser extension shortcut settings)
  - Right-click context menu (`"Define selection"`)
  - Unobtrusive Shadow DOM selection icon (explicit click only; never auto-triggers lookup)
- [x] All three configurable presentation modes:
  - Floating Shadow DOM popup (default, smart viewport positioning, scroll/resize handling, Escape dismissal, light/dark themes)
  - Persistent Browser Sidebar (Firefox `sidebar_action`, Chrome/Edge `sidePanel`)
  - Toolbar Popup with manual search & quick active toggle
- [x] Provider abstraction (`DictionaryProvider`) with two free keyless online providers (`dictionaryapi.dev` primary, `freedictionaryapi.com` secondary).
- [x] Bundled **WordNet 3.1** offline English dictionary (`147,478` words, `117,791` synsets, `4.45 MB` gzipped) indexed into sharded IndexedDB with SHA-256 verification, morphological inflection fallback, quota/corruption error handling, and JSON pack updater.
- [x] Automatic source selection, online-first, online-with-fallback, and strict zero-network offline-only modes.
- [x] Local online lookup cache (7-day TTL, 300-entry LRU, in-flight request deduplication, manual clear), strictly decoupled from the offline dictionary.
- [x] Full Settings UI (`options.html`) with persisted preferences, offline dataset status/rebuild/import, cache stats, and complete license/privacy disclosures.
- [x] Firefox PDF.js compatibility investigation, empirical testing, and graceful Sidebar fallback.
- [x] Comprehensive unit, integration, security, and real-browser E2E tests + reproducible `.xpi` / `.zip` packaging.
- [x] Complete developer, security, provider, testing, deployment, and AI-agent handover documentation.

---

## Remaining Optional Phase 1 Polish (Post-Review / Store Submission)

- [ ] Submit signed Firefox package & source archive to AMO (`addons.mozilla.org`).
- [ ] Submit Chromium packages to Chrome Web Store and Microsoft Edge Add-ons.
- [ ] Add keyboard focus-trap polish & customizable font-size option in Settings if requested by user feedback.
- [ ] Optional Open English WordNet (OEWN 2026, CC-BY 4.0) offline dictionary pack compiler script for users wanting newer post-WordNet-3.1 vocabulary via Settings → "Update from JSON Pack…".

---

## Deferred — Phase 2: Local OCR & Non-Selectable Content (NOT AUTHORIZED — Awaiting Written Owner Approval)

> **STOP:** Phase 2 is strictly **NOT authorized** for implementation until the project owner reviews Phase 1 and gives explicit written approval. No OCR packages, WASM binaries, or screenshot permissions are installed or requested in Phase 1.

See [docs/PHASE2_OCR_PROPOSAL.md](PHASE2_OCR_PROPOSAL.md) for the complete architectural design covering:
- User-initiated region capture (explicit gesture only)
- Local `Tesseract.js` WebAssembly deployment under MV3 CSP (`wasm-unsafe-eval`)
- Bundled English traineddata (`eng.traineddata.gz`)
- Confidence scoring and interactive word selection reusing Phase 1's `DictionaryService`

---

## Future Enhancements (Phase 3+)

- Additional language dictionaries (opt-in language packs).
- Optional local vocabulary bookmark/export list (100% local, no accounts).
- Optional `opendictionary.dev` v3 provider for multi-accent IPA audio.
