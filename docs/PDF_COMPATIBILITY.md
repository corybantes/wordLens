# Firefox & Cross-Browser PDF Compatibility Report

## 1. Investigation Summary

Firefox renders PDFs inside its built-in **PDF.js** viewer (`resource://pdf.js/...` internal context). By Mozilla security policy (tracked in [Mozilla Bug 1454760](https://bugzilla.mozilla.org/show_bug.cgi?id=1454760)), **WebExtension content scripts and `scripting.executeScript` are intentionally blocked from executing inside the built-in PDF.js viewer**, even when the visible tab URL is `https://.../document.pdf` or `file:///.../document.pdf`.

Chrome and Microsoft Edge enforce an equivalent restriction inside their built-in Chromium PDF viewer plugin.

WordLens does **not** disable Firefox's built-in PDF viewer and does **not** bundle a custom PDF viewer in Phase 1. Instead, it uses supported WebExtensions APIs and graceful presentation fallback.

---

## 2. Empirical Verification (Tested on Installed Desktop Browsers)

Testing was executed on `tests/e2e/sample.pdf` served with `Content-Type: application/pdf` via `npm run test:e2e`:

- **Firefox `152.0.6` (`dist/firefox` loaded via WebDriver BiDi):**
  - `contentType`: `"application/pdf"`
  - `hasPdfViewer`: `true` (built-in PDF.js active)
  - `textLayerCount`: `2` (PDF text rendered in selectable `.textLayer`)
  - `wordlensDomPresent`: `false` — **empirically confirms Firefox 152 blocks content scripts inside PDF.js.**
- **Microsoft Edge `159.0.4402.78` (`dist/edge`, Chromium 159):**
  - `pdfContentScriptInjected`: `false` — **empirically confirms Chromium's built-in PDF viewer blocks content scripts.**

---

## 3. PDF Compatibility Matrix

| Activation / Presentation Mechanism | Firefox Built-in PDF.js (HTTP/HTTPS PDF) | Firefox Built-in PDF.js (`file://` PDF) | Chrome / Edge Built-in PDF Viewer | WordLens Behavior & Fallback |
|---|---|---|---|---|
| **Right-click `"Define selection"` (`contextMenus` + `info.selectionText`)** | **Supported** (browser supplies `info.selectionText` directly to background without content scripts) | **Supported** (browser-level `menus` API reads text-layer selection) | **Supported** (Chromium supplies `info.selectionText` to `contextMenus.onClicked`) | WordLens detects PDF URL (`classifyTabUrl`), **synchronously opens the Browser Sidebar** (`sidebarAction.open()` / `sidePanel.open()`) inside the user gesture, and displays the definition with a clear fallback notice. |
| **Keyboard shortcut (`Alt+Shift+D`)** | **Restricted** (no content script or `scripting.executeScript` allowed in PDF.js to read `window.getSelection()`) | **Restricted** | **Restricted** | WordLens detects the PDF URL, opens the **Sidebar** (or Toolbar Popup) synchronously, and displays clear guidance to right-click `"Define selection"` or type into the Sidebar search bar. |
| **Selection Icon** | **Unavailable** (requires injected DOM inside the page) | **Unavailable** | **Unavailable** | Not injected due to browser PDF viewer isolation; does not throw errors or break PDF reading. |
| **Floating Popup** | **Unavailable** (cannot inject DOM into privileged PDF viewer) | **Unavailable** | **Unavailable** | **Automatic fallback to Sidebar** (or Toolbar Popup + toolbar badge indicator if sidebar cannot open). |
| **Extension Sidebar (`sidebar_action` / `sidePanel`)** | **Fully Supported** | **Fully Supported** | **Fully Supported** | Works completely outside the PDF DOM; supports both context-menu lookups and direct manual typing. |
| **Toolbar Popup (`action.default_popup`)** | **Fully Supported** | **Fully Supported** | **Fully Supported** | Always accessible from toolbar for manual lookup and viewing the latest context-menu definition. |

---

## 4. Recommended User Workflow for PDFs in Firefox

1. Open any text-based PDF in Firefox's built-in PDF viewer.
2. Highlight an unfamiliar English word or short phrase.
3. Right-click and select **"Define selection"**.
4. WordLens routes the selection to the **WordLens Sidebar** (via `contextMenus` `info.selectionText` and synchronous `sidebarAction.open()`), displaying the definition using either online Wiktionary or the local offline WordNet 3.1 dictionary.
5. For scanned/image-only PDFs where text cannot be selected, OCR support is designed for Phase 2 (see [PHASE2_OCR_PROPOSAL.md](PHASE2_OCR_PROPOSAL.md)) and is pending explicit project-owner approval.

> **Verification Note:** Firefox's built-in PDF.js restriction (preventing content scripts, keyboard shortcuts, and floating popups) is a documented browser platform limitation—**not a WordLens defect**—and has been empirically confirmed in Firefox `152.0.6`. The right-click → `"Define selection"` → Sidebar fallback is implemented and documented as the supported workflow, but has not been independently verified end-to-end in automated test logs.
