# WordLens Phase 1 — Public Release Readiness & Store Checklists

> **Governance Reminder:** No packages have been published, no public repositories/tags created, and no store agreements accepted. All artifacts are prepared locally for owner review and approval.

---

## 1. Release Artifacts & Verified SHA-256 Checksums

All 5 packages (4 browser extension archives + 1 clean AMO/GitHub source archive) were rebuilt after context-menu, opaque-theme, and MIT `LICENSE` updates, verified deterministic across repeated runs, and inspected (`22` files per browser archive including `LICENSE`, `THIRD_PARTY_NOTICES.txt`, and `data/WORDNET_LICENSE.txt`; zero dev files, zero test fixtures, zero secrets):

```text
f0f2741e6969c64f92c8e013cc6a20a1da590a7bbd8c6717e89c35975b8be3e2  wordlens-firefox-v1.0.0.xpi  (4.60 MB)
f0f2741e6969c64f92c8e013cc6a20a1da590a7bbd8c6717e89c35975b8be3e2  wordlens-firefox-v1.0.0.zip  (4.60 MB)
56e92d035fee2dc0fb6b7ebb43435f07d9c1a1ea1473e0e5a90d282fefa9e8ee  wordlens-chrome-v1.0.0.zip   (4.60 MB)
56e92d035fee2dc0fb6b7ebb43435f07d9c1a1ea1473e0e5a90d282fefa9e8ee  wordlens-edge-v1.0.0.zip     (4.60 MB)
```
Plus clean AMO/GitHub source archive `wordlens-source-v1.0.0.zip` (`~437 KB`, `96` files; exact SHA-256 recorded in `artifacts/SHA256SUMS.txt`).
Checksum manifest written to: `artifacts/SHA256SUMS.txt`.  
Full zero-cost-first rollout strategy (AMO free, Edge Add-ons free, GitHub Releases free, CWS \$5 fee): `docs/PHASE1_AUDIT/POST_AUDIT_REMEDIATION/FREE_DISTRIBUTION_PLAN.md`.  
Captured UI screenshots: `docs/PHASE1_AUDIT/POST_AUDIT_REMEDIATION/screenshots/`.

---

## 2. Draft Release Notes (`v1.0.0` — Phase 1)

- **English Dictionary Extension (Online + Offline):** Combines free keyless Wiktionary APIs (`dictionaryapi.dev` default, `freedictionaryapi.com` optional) with a bundled, frequency-ranked **147,478-word WordNet 3.1** offline lexical database stored in sharded IndexedDB.
- **Three Independently Configurable Activations:** Keyboard shortcut (`Alt+Shift+D`, customizable in browser settings), right-click `"Define selection"` context menu, and unobtrusive Shadow DOM selection icon (never triggers automatically on text highlight).
- **Three Presentation Modes:** Viewport-aware Shadow DOM floating popup (default), persistent browser sidebar (`sidebar_action` in Firefox / `sidePanel` in Chrome & Edge), and toolbar popup with manual search & pause toggle.
- **PDF & Restricted Page Fallback:** Right-click `"Define selection"` inside built-in PDF viewers automatically opens the WordLens sidebar with clear fallback guidance.
- **Privacy & Security:** Zero accounts, zero telemetry, zero browsing history access, strict zero-network `offline-only` mode, XSS-safe `textContent` rendering, and runtime-validated extension messaging.

---

## 3. Store Readiness Checklists

### A. Mozilla Firefox Add-ons (AMO) — Primary Target
- [x] Valid MV3 Firefox manifest (`background.scripts`, `sidebar_action`, `gecko.id: wordlens@wordlens.dev`, `strict_min_version: 140.0`, `data_collection_permissions`).
- [x] Reproducible `.xpi`, `.zip`, and clean AMO source archive (`wordlens-source-v1.0.0.zip`) verified (`4.60 MB`, well below 200 MB AMO cap).
- [x] Finalized MIT `LICENSE` (`Copyright (c) 2026 corybantes`) + `THIRD_PARTY_NOTICES.txt` + `data/WORDNET_LICENSE.txt` bundled and verified in archive.
- [x] Real Firefox `152.0.6` automated E2E verification passed (including opaque floating popup and empirical PDF.js content-script restriction check).
- [x] Owner manual testing in Firefox completed (`FFX-01`–`FFX-03` PASS; `FFX-04` built-in PDF.js platform limitation accurately documented as non-defect—keyboard shortcuts and floating popups unavailable in PDF.js; right-click → `"Define selection"` → Sidebar fallback documented as supported workflow, not claimed independently verified).
- [x] Store screenshots captured (`docs/PHASE1_AUDIT/POST_AUDIT_REMEDIATION/screenshots/`).
- [ ] **Owner-controlled publication step (not executed by agent):** Review AMO `data_collection_permissions` note in `PRIVACY_AUDIT.md` and upload `wordlens-firefox-v1.0.0.zip` + `wordlens-source-v1.0.0.zip` via AMO Developer Hub when ready.

### B. Microsoft Edge Add-ons
- [x] Valid Chromium MV3 manifest (`background.service_worker`, `side_panel`, `sidePanel` permission).
- [x] Finalized MIT `LICENSE` (`Copyright (c) 2026 corybantes`) + third-party notices bundled and verified.
- [x] Real Microsoft Edge `159.0.4402.78` E2E verification passed end-to-end (floating popup light/dark, options persistence, offline IndexedDB `147,478` words, popup phrase, sidebar inflection) + 5 screenshots captured.
- [x] Owner manual testing in Microsoft Edge completed (`EDG-01`–`EDG-03` PASS).
- [x] Package `artifacts/wordlens-edge-v1.0.0.zip` verified (`22` clean files + notices + SHA-256).
- [ ] **Owner-controlled publication step (not executed by agent):** Submit `wordlens-edge-v1.0.0.zip` and privacy disclosure (`PRIVACY_AUDIT.md`) to Microsoft Partner Center (free) when ready.

### C. Google Chrome Web Store
- [x] Valid Chromium MV3 manifest (`dist/chrome/manifest.json`) audited by `verify:manifests`.
- [x] Finalized MIT `LICENSE` (`Copyright (c) 2026 corybantes`) + third-party notices bundled and verified.
- [x] Package `artifacts/wordlens-chrome-v1.0.0.zip` verified (`22` clean files + notices + SHA-256).
- [x] Owner manual testing in Google Chrome completed (`CHR-01`–`CHR-07` PASS, including confirmation that **DEF-015** duplicate context-menu error and **DEF-016** transparent popup issue are resolved).
- [ ] **Owner-controlled publication decision (not executed by agent):** Decide whether to pay the \$5 USD one-time Chrome Web Store developer registration fee to submit `wordlens-chrome-v1.0.0.zip` or distribute Chrome builds via free GitHub Releases direct ZIP (`FREE_DISTRIBUTION_PLAN.md`).
