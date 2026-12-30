# Task 4 — Zero-Cost-First Free Public Distribution Plan

> **Important:** Nothing has been published, uploaded, tagged, or submitted. All packages, checksums, and listing materials are prepared locally for project-owner review and execution.

---

## 1. Cost Comparison & Recommended Free Rollout Order

| Distribution Channel | Developer Registration Fee | Auto-Updates | Signing & User Trust | Recommended Phase 1 Priority |
|---|---|---|---|---|
| **1. Mozilla Firefox Add-ons (AMO)** | **\$0 (Free)** — free Mozilla account | Yes (automatic) | Signed by Mozilla | **Priority 1 (Launch immediately)** |
| **2. Microsoft Edge Add-ons** | **\$0 (Free)** — free Microsoft Partner Center account | Yes (automatic) | Signed by Microsoft | **Priority 2 (Launch immediately)** |
| **3. GitHub Releases (Direct Downloads + Source)** | **\$0 (Free)** — free GitHub account | Manual only | Checksums (`SHA256SUMS.txt`) + open source | **Priority 3 (Launch alongside AMO & Edge)** |
| **4. Google Chrome Web Store (CWS)** | **\$5 USD one-time fee** (Google policy; no free CWS developer tier exists) | Yes (automatic) | Signed by Google | **Optional / Deferred until owner decides to pay \$5 fee** |

> **Honest Distinction Between Distribution Methods:**
> - **Official Browser Stores (AMO, Edge Add-ons, CWS):** One-click install, browser-signed packages, automatic background updates, no developer-mode warnings.
> - **GitHub Releases / Downloaded ZIPs:** 100% free, transparent, and checksum-verifiable—**NOT equivalent to store installation**:
>   - In **Chrome**, users must unzip `wordlens-chrome-v1.0.0.zip`, open `chrome://extensions/`, enable **Developer mode**, and click **Load unpacked** (no automatic updates; Chrome may periodically show a Developer Mode extension reminder).
>   - In **Firefox**, release builds require signed `.xpi` files; unsigned `.xpi`/`.zip` files only load temporarily via `about:debugging` and disappear on browser restart unless signed through AMO's free **unlisted self-distribution** signing workflow.

---

## 2. Prepared Release Artifacts (`artifacts/`)

All 5 deterministic archives + SHA-256 manifest (`artifacts/SHA256SUMS.txt`) are built and verified:
- `artifacts/wordlens-firefox-v1.0.0.xpi` (`4.60 MB`) — Firefox AMO / signed self-distribution package
- `artifacts/wordlens-firefox-v1.0.0.zip` (`4.60 MB`) — Firefox AMO upload ZIP
- `artifacts/wordlens-edge-v1.0.0.zip` (`4.60 MB`) — Microsoft Edge Add-ons upload ZIP
- `artifacts/wordlens-chrome-v1.0.0.zip` (`4.60 MB`) — Chrome Web Store upload ZIP & manual Chrome unpacked ZIP
- `artifacts/wordlens-source-v1.0.0.zip` (`196.7 KB`, `85` source files) — Clean AMO reviewer source archive & GitHub Releases source tarball
- `artifacts/SHA256SUMS.txt` — Freshly generated SHA-256 checksums for all 5 archives
- Store/QA Screenshots (`docs/PHASE1_AUDIT/POST_AUDIT_REMEDIATION/screenshots/`): `edge-floating-light.png`, `edge-floating-dark.png`, `edge-popup-dark.png`, `edge-sidebar-dark.png`, `edge-options-dark.png`.

---

## 3. Ready-to-Use Store Listing Metadata (AMO, Edge, CWS)

- **Name:** WordLens
- **Short Summary (≤ 132 chars):** Lightweight English dictionary extension with online Wiktionary & bundled 147k-word offline WordNet, themes, and privacy-first design.
- **Full Description (avoids Princeton trademark in advertising per WordNet license):**
  > WordLens helps you quickly understand unfamiliar English words and phrases while reading webpages and text-based PDFs—both online and completely offline.
  >
  > **Key Features:**
  > - **Explicit lookup only:** Highlighting text never triggers automatic lookups or transmits text. Choose any combination of Keyboard shortcut (`Alt+Shift+D`, customizable), Right-click `"Define selection"`, or an unobtrusive Selection icon.
  > - **Three display modes:** Floating popup (default), persistent Browser Sidebar, or Toolbar Popup—all with crisp opaque Light, Dark, and System themes.
  > - **Works offline out of the box:** Includes a bundled, frequency-ranked 147,478-word English lexical database indexed locally in IndexedDB, plus optional free online Wiktionary lookups with IPA phonetics, audio pronunciation, examples, and synonyms.
  > - **Privacy first:** No user accounts, no tracking, no analytics, no browsing history access, and a strict zero-network Offline-only mode.
  >
  > **PDF Support:** Native browser PDF viewers restrict injected popups; right-click selected text in a PDF and choose `"Define selection"` to open the definition cleanly in the WordLens Sidebar.
- **Privacy Disclosure:** Copy verbatim from `docs/PHASE1_AUDIT/PRIVACY_AUDIT.md` Section 3.
- **Permissions Justification:** Copy from `docs/SECURITY.md` Section 1 (`activeTab`, `contextMenus`, `scripting`, `storage`, `sidePanel` on Chromium, narrow API `host_permissions` only).

---

## 4. Browser-by-Browser Free Submission Guides

### A. Mozilla Firefox Add-ons (AMO — Free)
1. Confirm the latest rebuilt packages (`artifacts/wordlens-firefox-v1.0.0.zip` and `artifacts/wordlens-source-v1.0.0.zip`) include the finalized MIT `LICENSE` (`Copyright (c) 2026 corybantes`) and match `artifacts/SHA256SUMS.txt`.
2. Sign in to https://addons.mozilla.org/developers/ with a free Mozilla Account.
3. Click **Submit a New Add-on** → select **On this site** (public AMO listing) or **On your own** (free Mozilla signing for direct `.xpi` distribution).
4. Upload `artifacts/wordlens-firefox-v1.0.0.zip`.
5. When asked **"Does your add-on need to provide source code?"**, select **Yes** and upload `artifacts/wordlens-source-v1.0.0.zip`.
6. Paste **Reviewer Notes**:
   ```text
   Build Environment: Node.js 20+ (tested on Node v24.11.1, npm 11.6.2).
   Exact Reproduction Commands:
     npm ci
     npm run dict:build
     npm run icons:generate
     npm run build:firefox
   Output directory: dist/firefox/
   Privacy Note: WordLens collects zero developer telemetry or analytics. Online mode sends only explicitly user-triggered English words (<= 5 words / 80 chars) over HTTPS to api.dictionaryapi.dev or freedictionaryapi.com. Offline-only mode makes zero network requests.
   ```
7. Upload screenshots from `docs/PHASE1_AUDIT/POST_AUDIT_REMEDIATION/screenshots/` and submit.

### B. Microsoft Edge Add-ons (Free)
1. Enroll for free at https://partner.microsoft.com/dashboard/microsoftedge/ using a personal Microsoft account (no registration fee as of 2026).
2. Create a new extension and upload `artifacts/wordlens-edge-v1.0.0.zip`.
3. Paste the listing metadata, permissions justification, privacy disclosure, and screenshots.
4. Provide testing instructions (select an English word on any webpage, click selection icon or right-click `"Define selection"`, or test Offline-only mode in Settings) and submit.

### C. GitHub Releases (Free Direct Distribution)
1. When ready and approved by the owner, initialize git (`git init`), commit verified source, create a public GitHub repository, and create tag `v1.0.0`.
2. Attach to GitHub Release `v1.0.0`:
   - `wordlens-firefox-v1.0.0.xpi` (note: once signed via AMO, replace with signed `.xpi` for one-click Firefox install)
   - `wordlens-edge-v1.0.0.zip`
   - `wordlens-chrome-v1.0.0.zip` (with clear manual unpacked instructions)
   - `wordlens-source-v1.0.0.zip`
   - `SHA256SUMS.txt`
3. Include installation instructions, MIT `LICENSE`, `THIRD_PARTY_NOTICES.txt`, and Privacy Disclosure in the release body.

### D. Google Chrome Web Store (\$5 USD One-Time Fee — Optional)
- **Current requirement:** Google requires a **\$5 USD one-time developer registration fee** at https://chrome.google.com/webstore/devconsole (there is no free Chrome Web Store publishing tier).
- **Free alternative for Chrome users:** Direct ZIP download (`wordlens-chrome-v1.0.0.zip`) via GitHub Releases with manual unpacked installation (`chrome://extensions/` → Developer mode → **Load unpacked**), clearly documenting that manual unpacked installs do not receive automatic updates.
- **When/if owner opts to publish to CWS:** Complete manual Chrome smoke testing first (`MANUAL_SMOKE_TEST_GUIDE.md`), upload `artifacts/wordlens-chrome-v1.0.0.zip`, complete Privacy Practices tab using `docs/SECURITY.md` & `PRIVACY_AUDIT.md`, and submit.
