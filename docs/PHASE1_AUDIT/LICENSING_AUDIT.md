# WordLens Phase 1 — Third-Party Licensing & Attribution Audit

**Audit Standard:** Every bundled component, remotely accessed dictionary API, media source, icon, font, and build/test dependency was independently inspected from its actual package manifest, license file, or official terms.

---

## 1. Distributed & Consumed Components Inventory

| Component | Version | Source | License | License URL | Distributed or Remote? | Obligations & Restrictions | Compliance Action Taken |
|---|---|---|---|---|---|---|---|
| **`webextension-polyfill`** | `0.12.0` | `https://github.com/mozilla/webextension-polyfill` (Mozilla) | **MPL-2.0** (File-level weak copyleft) | `https://www.mozilla.org/en-US/MPL/2.0/` | **Distributed** (bundled inside `background.js`, `content.js`, UI bundles) | MPL-2.0 §§ 3.1, 3.2(a), 3.4: Preserve license/copyright notices; inform Executable Form recipients how to obtain unmodified Covered Software Source Code Form under MPL-2.0 at no charge. Does NOT force WordLens's own separate files to become MPL-2.0 ("Larger Work", § 3.3). | **Fixed (DEF-003):** Added `THIRD_PARTY_NOTICES.txt` (root & bundled in every `.xpi`/`.zip`) with MPL-2.0 notice + source URL; added attribution in `src/ui/options.html`; enforced in `scripts/verify-manifests.mjs`. |
| **Princeton WordNet 3.1 Lexical Database** | `3.1` (compiled via `wordnet-db@3.1.14`) | `https://wordnet.princeton.edu/` (via `github.com/moos/wordnet-db`) | **Princeton WordNet 3.0/3.1 License** (database); MIT (`wordnet-db` npm wrapper) | `https://wordnet.princeton.edu/license-and-commercial-use` | **Distributed** (`data/wordnet-dict.json.gz`, `4.54 MB`) | Must include Princeton copyright notice (`WordNet 3.0 Copyright 2006 by Princeton University. All rights reserved.`) and warranty disclaimer on ALL copies & modifications. **Trademark restriction:** Must NOT use "Princeton University" or "Princeton" in advertising or publicity pertaining to distribution. | Full verbatim license bundled in `data/WORDNET_LICENSE.txt` and `THIRD_PARTY_NOTICES.txt`; attribution shown in UI & Settings; store copy avoids promotional use of Princeton trademark. |
| **Free Dictionary API (Service & Definitions)** | API v2 | `https://dictionaryapi.dev/` (`api.dictionaryapi.dev`) | Service: open-source API; **Content:** Wiktionary (**CC BY-SA 3.0 / 4.0**) | `https://creativecommons.org/licenses/by-sa/4.0/` | **Remote only** (never bundled; temporarily cached locally for 7 days) | Attribution to Wiktionary & license required when displaying definitions. ShareAlike applies to redistributed derivatives of Wiktionary text (WordLens displays live responses with attribution and links back to Wiktionary source URLs). | UI attribution footer renders provider name, license name, and safe HTTPS link to Wiktionary source URL; documented in `THIRD_PARTY_NOTICES.txt`. |
| **FreeDictionaryAPI.com (Service & Definitions)** | API v1 | `https://freedictionaryapi.com/` | Service: public free API; **Content:** Wiktionary (**CC BY-SA 4.0**) | `https://creativecommons.org/licenses/by-sa/4.0/` | **Remote only** (opt-in secondary provider) | Requires visible attribution to `FreeDictionaryAPI.com` and link back to original Wiktionary entry returned by API. | UI attribution footer renders `Source: FreeDictionaryAPI.com / Wiktionary (CC BY-SA 4.0)` and clickable link to API-returned `source.url`. |
| **Pronunciation Audio Clips** | Dynamic | Wikimedia Commons / dictionary media URLs returned by `dictionaryapi.dev` | Individual Wikimedia Commons free licenses (typically **CC BY-SA** / **Public Domain**) | `https://commons.wikimedia.org/` | **Remote only** (streamed on explicit user click; never bundled) | Audio clips carry per-file licenses; WordLens preserves optional `licenseName` & `sourceUrl` metadata on `PhoneticInfo` and never redistributes audio files. | Validated HTTPS-only playback; documented in `THIRD_PARTY_NOTICES.txt`. |
| **WordLens Icons** | `1.0.0` | `scripts/generate-icons.mjs` | Original WordLens asset | N/A | **Distributed** (`icons/icon*.{svg,png}`) | None (100% procedurally generated in-repo). | Verified original source in `scripts/generate-icons.mjs`. |
| **Fonts** | System stack | OS system fonts (`-apple-system`, `Segoe UI`, `Roboto`, `Inter`, `Arial`) | OS-provided | N/A | **Not distributed** | None (zero font files bundled). | Verified zero `.woff`/`.ttf` assets in `dist/` or `artifacts/`. |
| **Build & Test DevDependencies** (`vite`, `vitest`, `typescript`, `eslint`, `prettier`, `jsdom`, `fake-indexeddb`, `playwright-core`, `@vitest/coverage-v8`, `wordnet-db`) | Locked in `package-lock.json` | npm registry | MIT (140), Apache-2.0 (18), MPL-2.0 (13), ISC (7), BSD-2/3 (10), BlueOak-1.0.0 (3) | SPDX standard | **Build/test time only** (NOT distributed in extension packages) | Zero GPL/AGPL/unknown licenses in lockfile. | Verified via lockfile license scan (`package-lock.json`). |

---

## 2. WordLens Project License & Remaining Considerations

1. **WordLens Original Code License — MIT License (Finalized):**
   - Root `LICENSE` finalized with `Copyright (c) 2026 corybantes` and complete standard MIT License text; `"license": "MIT"` set in `package.json`; `LICENSE` is bundled inside every `.xpi` / `.zip` and source archive and verified by `scripts/verify-manifests.mjs` and `tests/integration/securityAudit.test.ts`.
   - Scope strictly covers WordLens's own original source code, build scripts, stylesheets, documentation, and original icons. It is compatible with bundling unmodified MPL-2.0 `webextension-polyfill` as part of a Larger Work under MPL-2.0 § 3.3, and does **not** alter or override WordNet's Princeton license, `webextension-polyfill`'s MPL-2.0 license, Wiktionary CC BY-SA, or Wikimedia audio licenses.
2. **Online API Terms Stability:** Neither `dictionaryapi.dev` nor `freedictionaryapi.com` offers a commercial SLA or formal contract. If WordLens later grows to high user volume, consider self-hosting or migrating to a formally governed Wiktionary/OEWN mirror while keeping the offline WordNet 3.1 fallback intact.

---

## 3. Compliance Verdict

With finalized root MIT `LICENSE` (`Copyright (c) 2026 corybantes`), `THIRD_PARTY_NOTICES.txt`, and `data/WORDNET_LICENSE.txt` all verified and bundled inside every release package (`.xpi`, `.zip`, and source archive), **all original-code and third-party licensing obligations are satisfied and release-ready**.
