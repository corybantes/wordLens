# Task 3 — WordLens MIT License Implementation & Third-Party Safeguards

## 1. License Scope Decision

WordLens's **original code, build scripts, stylesheets, documentation, and procedurally generated icons** are now licensed under the **MIT License**.

This does **NOT** replace, override, or relicense any third-party component, bundled lexical dataset, or remotely accessed dictionary/audio content.

---

## 2. Changes Implemented

1. **Top-Level `LICENSE` Finalized:**
   - Contains the complete standard MIT License text with the owner-confirmed copyright line:
     `Copyright (c) 2026 corybantes`
   - Includes a clear scope note pointing readers to `THIRD_PARTY_NOTICES.txt` and `data/WORDNET_LICENSE.txt` for third-party components.
2. **Metadata Updated:**
   - Added `"license": "MIT"` to `package.json`.
   - Added WordLens MIT License entry at the top of the Attribution section in `src/ui/options.html` while keeping all third-party attributions intact below it.
3. **Packaged in Every Distribution Archive:**
   - `scripts/build-extension.mjs` copies authoritative root `LICENSE` and `THIRD_PARTY_NOTICES.txt` directly into `dist/firefox/`, `dist/chrome/`, and `dist/edge/` so every `.xpi` and `.zip` ships with them (22 files per archive).
   - `scripts/package-extension.mjs` includes `LICENSE` and `THIRD_PARTY_NOTICES.txt` in `artifacts/wordlens-source-v1.0.0.zip`.
4. **Automated Verifiers Updated:**
   - `scripts/verify-manifests.mjs` asserts that every built browser target contains:
     - `LICENSE` with standard MIT License text.
     - `THIRD_PARTY_NOTICES.txt` with `MPL-2.0`, `webextension-polyfill`, `Princeton University`, and `Wiktionary`.
     - `data/WORDNET_LICENSE.txt` with `WordNet 3.0 Copyright 2006 by Princeton University`.
   - `tests/integration/securityAudit.test.ts` asserts root `LICENSE` (MIT) and preservation of all third-party notices.

---

## 3. Third-Party Licensing Matrix (Preserved Intact)

| Component | License | Safeguard Verified |
|---|---|---|
| WordLens original source, scripts, icons, docs | **MIT** | `LICENSE` in repo root, `dist/*`, `artifacts/*` |
| `webextension-polyfill@0.12.0` (bundled runtime) | **MPL-2.0** | Preserved in `THIRD_PARTY_NOTICES.txt` + Settings UI with source URL (`https://github.com/mozilla/webextension-polyfill`) |
| Princeton WordNet 3.1 lexical data (bundled offline) | **Princeton WordNet 3.0/3.1 License** | Verbatim `data/WORDNET_LICENSE.txt` + `THIRD_PARTY_NOTICES.txt` + UI attribution; Princeton trademark not used in advertising |
| Online definitions (`dictionaryapi.dev`, `freedictionaryapi.com`) | **Wiktionary CC BY-SA 3.0 / 4.0** | Remote only; attribution & HTTPS source URL shown in UI footer |
| Pronunciation audio clips | **Wikimedia Commons / source free licenses** | Remote only on user click; never bundled |

## 4. Verification Status
Finalized MIT `LICENSE` (`Copyright (c) 2026 corybantes`) is verified in repository root, `dist/{firefox,chrome,edge}/LICENSE`, all packaged `.xpi`/`.zip` archives, and `wordlens-source-v1.0.0.zip`. No licensing blockers remain.
