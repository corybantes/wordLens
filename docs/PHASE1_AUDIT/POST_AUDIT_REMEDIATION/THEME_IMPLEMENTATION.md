# Task 2 — Opaque UI Backgrounds & Light/Dark/System Theme Implementation

## 1. Root Cause of Observed Transparency Issue

Direct inspection of `src/styles/common.css` and `src/content/floatingPopup.ts` revealed the exact CSS Shadow DOM bug:

- `src/content/floatingPopup.ts` mounted the floating popup inside an isolated Shadow Root (`this.host.attachShadow({ mode: 'open' })`) and applied `data-theme="light"` or `data-theme="dark"` onto **`this.host`**.
- However, `src/styles/common.css` defined all theme custom properties (`--wl-bg`, `--wl-surface`, `--wl-border`, `--wl-text`, `--wl-shadow`) only on `:root`, `[data-theme='light']`, and `[data-theme='dark']`.
- **Inside a Shadow Root**, `:root` matches nothing, and `[data-theme='light']` / `[data-theme='dark']` do **not** match attributes on the shadow host (`:host([data-theme='...'])` is required). Consequently, `--wl-bg` and `--wl-border` resolved to **undefined (`transparent`)**, allowing the underlying webpage to show straight through the floating popup.

---

## 2. Theme & Visual Fixes Implemented

1. **Shadow DOM + Document Root Theme Tokens (`src/styles/common.css`):**
   - Defined all tokens across `:root, :host, [data-theme='light'], :host([data-theme='light'])` (Light) and `[data-theme='dark'], :host([data-theme='dark'])` (Dark).
   - Added `@media (prefers-color-scheme: dark)` fallback on `:root:not([data-theme='light']), :host(:not([data-theme='light']))` so there is no white flash in dark browsers before JS hydrates.
   - Added explicit `color-scheme: light` / `color-scheme: dark` and thin theme-aware scrollbars (`scrollbar-color`, `scrollbar-width: thin`).
   - Replaced semi-transparent dark badge/banner backgrounds with solid, high-contrast opaque colors:
     - **Light theme:** `#ffffff` primary surface, `#f8fafc` secondary bar/cards, `#cbd5e1` crisp borders, `#0f172a` dark text, `#2563eb` restrained blue accent.
     - **Dark theme:** `#181c24` neutral dark primary surface (not pure black), `#222834` elevated header/cards, `#3b4558` visible borders, `#f3f4f6` light text, `#60a5fa` restrained blue accent, opaque semantic surfaces (`#1e2d4a`, `#122d26`, `#322611`, `#36181c`).
   - Added clear `:hover`, `:active`, `:focus-visible`, and `:disabled` states while preserving `@media (prefers-reduced-motion: reduce)`.
2. **Belt-and-Suspenders Shadow DOM Application (`src/content/floatingPopup.ts`):**
   - Switched stylesheet import to `../styles/common.css?raw` (works identically in Vite 8 production builds and Vitest).
   - Applied `data-theme` to **both** `this.host` and `.wl-popup-shell`, with explicit opaque `background-color: var(--wl-bg, #ffffff)` fallbacks on `.wl-popup-shell`, `.wl-popup-bar`, and `.wl-popup-body`.
   - Added `updateTheme(preference)` so open popups and selection icons update immediately when Settings change.
3. **Live `System` Theme Synchronization (`src/ui/theme.ts`, `popup.ts`, `sidebar.ts`, `options.ts`, `content/index.ts`):**
   - Added `subscribeSystemThemeChanges()` listening to `window.matchMedia('(prefers-color-scheme: dark)')` so all open WordLens surfaces react live when the OS/browser switches between light and dark themes in `System` mode.
   - Explicit opaque `background-color` rules applied on `html`, `body`, `.wl-topbar`, `.wl-search-form`, `.wl-main`, and `.wl-statusbar` in `popup.html` and `sidebar.html`.

---

## 3. Verification & Visual Evidence

- **Automated Unit/Integration Regression (`tests/integration/uiRendering.test.ts`):** Verifies Shadow DOM stylesheet includes `:host([data-theme='light'])`, `:host([data-theme='dark'])`, and `background-color: var(--wl-bg, #ffffff)`, and verifies live `popup.updateTheme('dark')` updates both host and shell.
- **Automated Real Browser Computed-Style Verification (`npm run test:e2e`):**
  - Firefox `152.0.6` Floating Popup (Light): `window.getComputedStyle(shell).backgroundColor === "rgb(255, 255, 255)"` (**PASS**).
  - Edge `159.0.4402.78` Floating Popup (Light): `"rgb(255, 255, 255)"` (**PASS**).
  - Edge `159.0.4402.78` Floating Popup (Dark): `"rgb(24, 28, 36)"` (**PASS**).
  - Edge `159.0.4402.78` Toolbar Popup (Dark): `"rgb(24, 28, 36)"` (**PASS**).
  - Edge `159.0.4402.78` Sidebar (Dark): `"rgb(24, 28, 36)"` (**PASS**).
- **Captured Visual Evidence (`docs/PHASE1_AUDIT/POST_AUDIT_REMEDIATION/screenshots/`):**
  - `edge-floating-light.png` — Opaque white floating popup over light webpage.
  - `edge-floating-dark.png` — Opaque dark (`#181c24`) floating popup over white webpage (zero bleed-through).
  - `edge-popup-dark.png` — Opaque dark toolbar popup with offline phrase lookup (`ice cream`).
  - `edge-sidebar-dark.png` — Opaque dark sidebar with offline inflection lookup (`stories` → `story`).
  - `edge-options-dark.png` — Opaque dark Settings page with distinct elevated cards and crisp controls.
