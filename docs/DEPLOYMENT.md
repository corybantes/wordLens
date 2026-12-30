# WordLens Deployment Guide (Firefox, Chrome & Microsoft Edge)

WordLens produces reproducible, browser-specific Manifest V3 builds from a single TypeScript codebase:

| Target | Unpacked Build Output | Packaged Release Artifact | Store Registration Fee | Package Size Limit |
|---|---|---|---|---|
| **Firefox (Primary)** | `dist/firefox/` | `artifacts/wordlens-firefox-v1.0.0.xpi` & `.zip` | **Free** (Mozilla Account) | 200 MB |
| **Google Chrome** | `dist/chrome/` | `artifacts/wordlens-chrome-v1.0.0.zip` | **$5 USD** (one-time developer fee) | 128 MB+ (CWS limits) |
| **Microsoft Edge** | `dist/edge/` | `artifacts/wordlens-edge-v1.0.0.zip` | **Free** (Microsoft Partner Center) | Chromium/Partner Center standard |

> All local development, building, testing, and packaging are 100% free and require zero paid infrastructure.

---

## Prerequisites & Reproducible Build

```bash
npm install
npm run dict:build        # Compiles WordNet 3.1 -> public/data/wordnet-dict.json.gz (4.45 MB)
npm run icons:generate    # Generates SVG + 16/32/48/128 PNG icons
npm run build:all         # Builds dist/firefox, dist/chrome, dist/edge
npm run verify:manifests  # Audits permissions, CSP, assets, and Phase 1 scope compliance
npm run package           # Generates reproducible .xpi and .zip packages in artifacts/
```

---

## 1. Mozilla Firefox (Primary Target)

### A. Temporary Installation (Development & QA)
1. Run `npm run build:firefox`.
2. Open Firefox and navigate to `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…**.
4. Select `dist/firefox/manifest.json`.
5. Pin **WordLens** to the toolbar (optional) and click **Options** or open the toolbar popup to configure settings.
6. To customize the keyboard shortcut (`Alt+Shift+D`), open `about:addons` → gear icon → **Manage Extension Shortcuts**.

### B. Production Build & Packaging
```bash
npm run build:firefox
npm run verify:manifests
npm run package
```
Outputs:
- `artifacts/wordlens-firefox-v1.0.0.xpi` (for AMO or signed self-distribution)
- `artifacts/wordlens-firefox-v1.0.0.zip` (standard ZIP upload for AMO)

### C. AMO (addons.mozilla.org) Submission & Signing
1. Sign in to [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/) (free Mozilla account).
2. Choose **Submit a New Add-on** → choose **On this site** (public AMO listing) or **On your own** (self-distribution signing).
3. Upload `artifacts/wordlens-firefox-v1.0.0.zip`.
4. **Source Code Submission (Required by Mozilla for minified/bundled code):**
   - Because Vite compiles TypeScript into bundled `background.js`, `content.js`, and `assets/*.js`, upload a source archive containing `src/`, `scripts/`, `package.json`, `package-lock.json`, `tsconfig.json`, and `README.md` (excluding `node_modules/`, `dist/`, `artifacts/`).
   - Provide exact reviewer build instructions:
     ```bash
     npm ci
     npm run dict:build
     npm run icons:generate
     npm run build:firefox
     ```
5. Verify manifest compliance:
   - `browser_specific_settings.gecko.id`: `wordlens@wordlens.dev`
   - `browser_specific_settings.gecko.strict_min_version`: `140.0`
   - `browser_specific_settings.gecko.data_collection_permissions.required`: `["none"]`
6. Complete listing metadata (privacy policy matching `docs/SECURITY.md`, WordNet & Wiktionary attributions).

### D. Self-Distribution (Signed Unlisted `.xpi`)
1. On AMO Developer Hub, choose **On your own** during submission so Mozilla signs the `.xpi` without listing it publicly.
2. Download the signed `.xpi` file from AMO.
3. Host the signed `.xpi` and an optional `update_manifest.json` over HTTPS (and add `browser_specific_settings.gecko.update_url` before signing if using self-hosted auto-updates).
4. Note: Release Firefox enforces extension signing (`xpinstall.signatures.required = true`); unsigned `.xpi` packages can only be loaded temporarily via `about:debugging`.

### E. Updates & Versioning
1. Bump `"version"` in `package.json` (SemVer `MAJOR.MINOR.PATCH`).
2. Re-run `npm run build:firefox && npm run verify:manifests && npm run package`.
3. Upload the new `.zip` and matching source archive to AMO; Firefox updates installed users automatically.

---

## 2. Google Chrome

### A. Unpacked Developer Installation
1. Run `npm run build:chrome`.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `dist/chrome/` directory.
5. Customize shortcuts at `chrome://extensions/shortcuts`.

### B. Production Build & Packaging
```bash
npm run build:chrome
npm run verify:manifests
npm run package
```
Output: `artifacts/wordlens-chrome-v1.0.0.zip` (`4.50 MB`).

### C. Chrome Web Store Submission
1. Register a Chrome Web Store developer account at [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) (**$5 USD one-time registration fee**).
2. Click **New Item** and upload `artifacts/wordlens-chrome-v1.0.0.zip`.
3. Complete the **Privacy practices** tab:
   - Justify `activeTab`, `contextMenus`, `scripting`, `storage`, `sidePanel`, and narrow API `host_permissions` (`https://api.dictionaryapi.dev/*`, `https://freedictionaryapi.com/*`) using `docs/SECURITY.md`.
   - Certify that WordLens does not sell user data or collect browsing history.
4. Submit for review.

### D. Updates
Bump `"version"` in `package.json`, run `npm run build:chrome && npm run package`, and upload the updated ZIP under **Package → Upload new package** in the Developer Dashboard.

---

## 3. Microsoft Edge

### A. Developer Installation
1. Run `npm run build:edge`.
2. Open Microsoft Edge and navigate to `edge://extensions/`.
3. Enable **Developer mode** (left sidebar toggle).
4. Click **Load unpacked** and select the `dist/edge/` directory.
5. Customize shortcuts at `edge://extensions/shortcuts`.

### B. Production Build & Packaging
```bash
npm run build:edge
npm run verify:manifests
npm run package
```
Output: `artifacts/wordlens-edge-v1.0.0.zip` (`4.50 MB`).

### C. Microsoft Edge Add-ons Submission
1. Enroll in the Microsoft Edge program on [Microsoft Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/) (**Free** with a Microsoft account).
2. Create a new extension and upload `artifacts/wordlens-edge-v1.0.0.zip`.
3. Provide privacy disclosure, permission justifications, screenshots, and WordNet/Wiktionary attribution.
4. Submit for certification.

### D. Updates
Bump `"version"` in `package.json`, run `npm run build:edge && npm run package`, and upload the new package in Partner Center.
