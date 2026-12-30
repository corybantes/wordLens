# Phase 2 Architectural Proposal — Local OCR & Non-Selectable Content

> **Status: DESIGN PROPOSAL ONLY — NOT IMPLEMENTED AND NOT AUTHORIZED.**
> Per project governance, Phase 2 must NOT be implemented, and no OCR dependencies, WASM binaries, or screenshot capture permissions may be added until the project owner reviews Phase 1 and provides explicit written approval.

---

## 1. Proposed User Workflow

1. User views an image, canvas, scanned PDF, or other non-selectable content in the browser.
2. User explicitly triggers **"Read word from image (OCR)"** via toolbar action, context menu, or dedicated keyboard command (never automatic).
3. User drags a compact selection rectangle over the target text region on the visible tab (or selects an image element).
4. WordLens captures only the visible tab frame through browser-supported APIs, crops locally in memory to the user's selected bounding box, and discards the full frame immediately.
5. Local on-device OCR (`Tesseract.js` WebAssembly) extracts words + per-word confidence scores **100% locally** (zero images ever leave the user's machine).
6. Extracted text and confidence highlights are shown in the WordLens panel; user clicks or selects a word.
7. The selected word flows directly into **Phase 1's existing `DictionaryService`** (reusing normalization, caching, online providers, and offline WordNet 3.1 with zero duplication).

---

## 2. Technical Evaluation of `Tesseract.js` in Manifest V3

### A. Licensing
- **Tesseract.js** & **Tesseract OCR engine**: **Apache License 2.0** (permissive, commercial-use friendly, compatible with WordLens).
- **Trained language data (`tessdata_fast` / `eng.traineddata.gz`)**: **Apache License 2.0**.

### B. Manifest V3 Security & CSP Constraints
MV3 prohibits remotely hosted code and `blob:` worker URLs loaded from CDNs (`jsdelivr.net`, etc.). Compliant deployment requires:
1. Bundling all worker & WASM files locally inside the extension package (`tesseract/worker.min.js`, `tesseract/tesseract-core-simd.wasm.js`, `tesseract/tesseract-core-simd.wasm`, `tesseract/eng.traineddata.gz`).
2. Configuring `Tesseract.createWorker('eng', 1, { workerPath, corePath, langPath, workerBlobURL: false })` using `browser.runtime.getURL(...)`.
3. Adding `'wasm-unsafe-eval'` to `content_security_policy.extension_pages` (`script-src 'self' 'wasm-unsafe-eval'; object-src 'self';`).
4. **Never** running Tesseract inside Chromium's MV3 Service Worker (no DOM / short idle timeout / memory pressure); instead run OCR inside:
   - Firefox: Extension sidebar/popup page or dedicated extension worker page.
   - Chrome/Edge: MV3 `chrome.offscreen` document (with `offscreen` permission) or the extension Sidebar page.

### C. Asset Sizes & Performance Impact
| Asset | Approximate Size | Notes |
|---|---|---|
| `tesseract.js` + `worker.min.js` | ~120 KB | Lightweight JS coordinator |
| `tesseract-core-simd.wasm` | ~2.5–4.0 MB | SIMD-accelerated WASM binary |
| `eng.traineddata.gz` (`tessdata_fast`) | ~4.0 MB | Best balance of speed and accuracy for English UI/document text |
| **Total Phase 2 Delta** | **~7–8.5 MB** | Total extension size would grow from `4.5 MB` to `~12–13 MB` (still well below AMO's 200 MB limit) |

- **Expected latency:** ~300–900 ms for a cropped word/sentence region (`200×80 px`) on desktop CPUs after initial worker warm-up; worker should terminate after idle timeout (e.g., 30 seconds) to reclaim ~40–80 MB RAM.

### D. Screenshot Permissions & Cross-Browser Differences
- **API:** `browser.tabs.captureVisibleTab(windowId, { format: 'png' })`.
- **Permissions:** Works with `activeTab` upon an explicit user gesture (toolbar click, context menu click, or command) in both Firefox and Chrome/Edge — **without** requesting permanent `<all_urls>` or `desktopCapture`!
- **Browser Caveats:**
  - `captureVisibleTab` cannot capture browser-internal privileged pages (`about:*`, `chrome://*`, extension stores).
  - On high-DPI displays (`window.devicePixelRatio > 1`), crop coordinates must multiply CSS pixels by `devicePixelRatio`.
  - In Firefox's built-in PDF.js viewer, a region-selection overlay cannot be injected into the PDF DOM (Bug 1454760); therefore, PDF OCR would capture the visible viewport into a dedicated WordLens cropping tab/sidebar canvas where the user draws the box safely inside `moz-extension://`!

### E. Confidence Scores & Error Handling
- Tesseract returns per-word `confidence` (`0..100`).
- UI should visually flag low-confidence tokens (`< 65%`) so users can edit a misread letter inline before triggering dictionary lookup.
- Enforce grayscale + contrast preprocessing and minimum crop resolution upscaling (`2x`) on small webpage text to maximize accuracy.

---

## 3. Approval Checklist Required Before Implementation

- [ ] Project owner review & sign-off on Phase 1 deliverables.
- [ ] Explicit written approval to add `tesseract.js`, local WASM/traineddata assets (`+7–8.5 MB`), and `'wasm-unsafe-eval'` CSP directive.
- [ ] Decision on whether `eng.traineddata.gz` should be bundled directly or downloaded on-demand via user opt-in.
