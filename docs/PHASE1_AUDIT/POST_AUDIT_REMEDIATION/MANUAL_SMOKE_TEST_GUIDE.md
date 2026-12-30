# Task 5 — Manual Smoke Test Checklist & Sign-Off Ledger

**Manual QA Sign-Off Date:** 2026-12-30  
**Tested Browsers (Owner Manual Verification):** Google Chrome (`dist/chrome/`), Mozilla Firefox (`dist/firefox/`), Microsoft Edge (`dist/edge/`).

> **Honest Reporting Rule:** Automated E2E tests do **NOT** replace manual verification. Rows marked **PASS (Owner-confirmed)** reflect explicit confirmation from the project owner after manually testing the Phase 1 builds across Chrome, Firefox, and Microsoft Edge. Firefox's built-in PDF viewer restrictions are recorded as a documented browser platform limitation (**not a defect**), and the PDF right-click → Sidebar fallback is accurately documented without claiming independent verification unless explicitly performed.

---

## Pre-Test Builds Verified

- **Chrome:** Unpacked extension loaded from `dist/chrome/` via `chrome://extensions/` (Developer mode).
- **Firefox:** Temporary add-on loaded from `dist/firefox/manifest.json` via `about:debugging#/runtime/this-firefox`.
- **Edge:** Unpacked extension loaded from `dist/edge/` via `edge://extensions/` (Developer mode).

---

## Manual Verification Results Table

| Test ID | Browser | Feature | Expected Result | Actual Result | Pass/Fail | Evidence / Screenshot | Outstanding Issue |
|---|---|---|---|---|---|---|---|
| **CHR-01** | Chrome | Load unpacked `dist/chrome/` & inspect `chrome://extensions/` Errors (DEF-015 duplicate context-menu error) | Extension loads with **zero** duplicate context-menu ID errors (`Cannot create item with duplicate id wordlens-define-selection`) | Owner manually confirmed extension loads cleanly and duplicate context-menu error no longer occurs | **PASS (Owner-confirmed)** | Owner manual confirmation + `contextMenuManager.test.ts` (6/6 PASS) | None (DEF-015 resolved) |
| **CHR-02** | Chrome | Right-click context menu (`"Define selection"`) | Menu item appears once on selected text and defines word/phrase | Owner manually confirmed working correctly in Chrome | **PASS (Owner-confirmed)** | Owner manual confirmation | None |
| **CHR-03** | Chrome | Physical keyboard shortcut (`Alt+Shift+D`) | Defines selected word without triggering address bar | Owner manually confirmed working correctly in Chrome | **PASS (Owner-confirmed)** | Owner manual confirmation | None |
| **CHR-04** | Chrome | Floating popup (Light, Dark, System) | Fully opaque background (`#ffffff` light / `#181c24` dark), zero page bleed-through, crisp border, `Escape` closes | Owner manually confirmed working correctly in Chrome | **PASS (Owner-confirmed)** | Owner manual confirmation + automated Edge parity `screenshots/edge-floating-{light,dark}.png` | None (DEF-016 resolved) |
| **CHR-05** | Chrome | Side panel (Sidebar mode) & Toolbar popup | Both render opaque backgrounds in Light/Dark/System, search works, live theme sync works | Owner manually confirmed working correctly in Chrome | **PASS (Owner-confirmed)** | Owner manual confirmation + `screenshots/edge-{popup,sidebar}-dark.png` | None |
| **CHR-06** | Chrome | Settings persistence & Offline-only mode | Settings persist across browser restart; Offline-only defines words locally with network disabled | Owner manually confirmed working correctly in Chrome | **PASS (Owner-confirmed)** | Owner manual confirmation | None |
| **CHR-07** | Chrome | Extension Reload & Browser Restart | Reloading extension in `chrome://extensions/` and restarting Chrome produces zero duplicate context-menu errors and keeps menu working | Owner manually confirmed working correctly in Chrome | **PASS (Owner-confirmed)** | Owner manual confirmation + `contextMenuManager.test.ts` (6/6 PASS) | None |
| **FFX-01** | Firefox | Temporary install via `about:debugging` | Loads `wordlens@wordlens.dev` cleanly without manifest errors | Owner manually confirmed working correctly in Firefox | **PASS (Owner-confirmed)** | Owner manual confirmation + automated BiDi install (`Firefox 152.0.6`) | None |
| **FFX-02** | Firefox | Right-click `"Define selection"` & physical `Alt+Shift+D` on webpages | Both trigger lookup cleanly on ordinary webpages; independently toggleable in Settings | Owner manually confirmed working correctly on webpages in Firefox | **PASS (Owner-confirmed)** | Owner manual confirmation | None |
| **FFX-03** | Firefox | Floating popup, Sidebar (`sidebar_action`), Toolbar popup in Light/Dark/System | All 3 modes render opaque, readable backgrounds and sync theme live | Owner manually confirmed working correctly in Firefox | **PASS (Owner-confirmed)** | Owner manual confirmation + automated light bg (`rgb(255, 255, 255)`) | None |
| **FFX-04** | Firefox | Built-in PDF.js viewer (`tests/e2e/sample.pdf`) | Browser restricts content scripts inside built-in PDF.js: keyboard shortcuts & floating popups are unavailable; documented fallback is right-click → `"Define selection"` → Sidebar | **Browser platform limitation confirmed (NOT a defect):** keyboard shortcuts and floating popups are unavailable inside Firefox's restricted PDF.js environment. Documented right-click → `"Define selection"` → Sidebar fallback remains the supported workflow (not independently verified end-to-end here). | **PLATFORM LIMITATION (Non-defect; Fallback documented, not independently verified)** | Automated PDF.js content-script isolation confirmed (`hasPdfViewer: true`, `wordlensDomPresent: false` in Firefox `152.0.6`) + `docs/PDF_COMPATIBILITY.md` | None (documented Firefox platform restriction — Mozilla Bug 1454760) |
| **EDG-01** | Edge | Unpacked install via `edge://extensions/` & reload | Loads cleanly with zero errors; reload produces no duplicate context-menu ID error | Owner manually confirmed working correctly in Edge | **PASS (Owner-confirmed)** | Owner manual confirmation + automated Edge `159.0.4402.78` E2E | None |
| **EDG-02** | Edge | Right-click `"Define selection"` & physical `Alt+Shift+D` | Both invoke lookup cleanly across Floating, Side Panel, and Toolbar Popup modes | Owner manually confirmed working correctly in Edge | **PASS (Owner-confirmed)** | Owner manual confirmation | None |
| **EDG-03** | Edge | Light, Dark, System themes & Offline-only dictionary | All 3 modes opaque & readable; offline lookup works (`147,478` words) | Owner manually confirmed working correctly in Edge | **PASS (Owner-confirmed)** | Owner manual confirmation + `screenshots/edge-*.png` | None |

---

## Firefox Built-In PDF Viewer Platform Limitation (Not Classified as a Defect)

- **Unavailable inside Firefox's built-in PDF.js viewer:**
  - Keyboard shortcuts (`Alt+Shift+D`) cannot read page selections because Firefox blocks content scripts and `scripting.executeScript` inside PDF.js (Mozilla Bug 1454760).
  - Floating popups and selection icons cannot inject into the privileged PDF viewer DOM.
- **Documented supported workflow:** Right-click selected text inside the PDF → choose **"Define selection"** → view definition in the **WordLens Sidebar** (or search manually in the Sidebar / Toolbar Popup).
- **Honest verification disclosure:** Content-script isolation inside Firefox PDF.js is empirically verified; the interactive right-click → Sidebar fallback path is implemented and documented accurately in `docs/PDF_COMPATIBILITY.md`, but has not been independently verified end-to-end in automated test logs.
