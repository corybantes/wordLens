import commonStyles from '../styles/common.css?raw';
import type { LookupResult } from '../types/dictionary';
import type { DisplaySettings, ThemePreference } from '../types/settings';
import {
  renderLoadingView,
  renderLookupResult,
  type DefinitionViewCallbacks,
} from '../ui/definitionView';
import { applyThemeToElement } from '../ui/theme';

const POPUP_HOST_ID = 'wordlens-floating-popup-host';

const POPUP_EXTRA_STYLES = `
:host {
  all: initial;
  position: fixed;
  z-index: 2147483647;
  pointer-events: auto;
  opacity: 1;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, 'Helvetica Neue', Arial, sans-serif;
  font-size: 14px;
  line-height: 1.55;
}

.wl-popup-shell {
  width: 352px;
  max-width: calc(100vw - 24px);
  max-height: min(440px, calc(100vh - 24px));
  display: flex;
  flex-direction: column;
  background-color: var(--wl-bg, #ffffff);
  color: var(--wl-text, #0f172a);
  border: 1px solid var(--wl-border, #cbd5e1);
  border-radius: 12px;
  box-shadow: var(--wl-shadow, 0 14px 36px rgba(15, 23, 42, 0.2));
  overflow: hidden;
  opacity: 1;
}

.wl-popup-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 12px;
  background-color: var(--wl-surface, #f8fafc);
  border-bottom: 1px solid var(--wl-border, #cbd5e1);
}

.wl-popup-brand {
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--wl-text, #0f172a);
}

.wl-popup-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.wl-icon-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  background-color: transparent;
  color: var(--wl-text-secondary, #334155);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.wl-icon-action:hover {
  background-color: var(--wl-surface-hover, #eef2f6);
  color: var(--wl-text, #0f172a);
}

.wl-icon-action:active {
  background-color: var(--wl-surface-active, #e2e8f0);
}

.wl-popup-body {
  padding: 13px 14px 14px;
  background-color: var(--wl-bg, #ffffff);
  color: var(--wl-text, #0f172a);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-color: var(--wl-border, #cbd5e1) var(--wl-bg, #ffffff);
  scrollbar-width: thin;
}
`;

export interface PopupPosition {
  top: number;
  left: number;
  placement: 'below' | 'above';
}

/**
 * Pure positioning helper that keeps the floating popup within the visible viewport
 * without obstructing the selected text.
 */
export function computePopupPosition(
  anchor: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width'>,
  popupWidth: number,
  popupHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 12,
  gap = 10,
): PopupPosition {
  const safeWidth = Math.min(popupWidth, Math.max(200, viewportWidth - margin * 2));
  const safeHeight = Math.min(popupHeight, Math.max(120, viewportHeight - margin * 2));

  // Center horizontally around anchor, then clamp to viewport
  const anchorCenterX = anchor.left + anchor.width / 2;
  let left = anchorCenterX - safeWidth / 2;
  left = Math.max(margin, Math.min(left, viewportWidth - safeWidth - margin));

  const spaceBelow = viewportHeight - anchor.bottom - gap - margin;
  const spaceAbove = anchor.top - gap - margin;

  let top: number;
  let placement: 'below' | 'above';

  if (spaceBelow >= safeHeight || spaceBelow >= spaceAbove) {
    placement = 'below';
    top = Math.min(anchor.bottom + gap, viewportHeight - safeHeight - margin);
  } else {
    placement = 'above';
    top = Math.max(margin, anchor.top - safeHeight - gap);
  }

  top = Math.max(margin, Math.min(top, viewportHeight - safeHeight - margin));
  return {
    top: Math.round(top),
    left: Math.round(left),
    placement,
  };
}

export class FloatingPopupController {
  private host: HTMLElement | null = null;
  private shell: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private closeBtn: HTMLButtonElement | null = null;
  private previouslyFocused: HTMLElement | null = null;
  private anchorRect: DOMRect | null = null;
  private anchorScrollX = 0;
  private anchorScrollY = 0;
  private visible = false;
  private rafId: number | null = null;
  private readonly callbacks: DefinitionViewCallbacks;

  private readonly onWindowReposition = () => {
    if (!this.visible) {
      return;
    }
    if (this.rafId !== null) {
      return;
    }
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      this.reposition();
    });
  };

  constructor(callbacks: DefinitionViewCallbacks) {
    this.callbacks = callbacks;
  }

  private ensureMounted(): void {
    if (this.host) {
      return;
    }

    this.host = document.createElement('div');
    this.host.id = POPUP_HOST_ID;
    const shadow = this.host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `${commonStyles}\n${POPUP_EXTRA_STYLES}`;
    shadow.appendChild(style);

    const shell = document.createElement('div');
    shell.className = 'wl-popup-shell';
    shell.setAttribute('role', 'dialog');
    shell.setAttribute('aria-modal', 'false');
    shell.setAttribute('aria-labelledby', 'wl-popup-brand-title');

    const bar = document.createElement('div');
    bar.className = 'wl-popup-bar';

    const brand = document.createElement('span');
    brand.id = 'wl-popup-brand-title';
    brand.className = 'wl-popup-brand';
    brand.textContent = 'WordLens';
    bar.appendChild(brand);

    const actions = document.createElement('div');
    actions.className = 'wl-popup-actions';

    if (this.callbacks.onOpenSettings) {
      const settingsBtn = document.createElement('button');
      settingsBtn.type = 'button';
      settingsBtn.className = 'wl-icon-action';
      settingsBtn.textContent = 'Settings';
      settingsBtn.setAttribute('aria-label', 'Open WordLens settings');
      settingsBtn.addEventListener('click', () => {
        this.callbacks.onOpenSettings?.();
      });
      actions.appendChild(settingsBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'wl-icon-action';
    closeBtn.textContent = '✕';
    closeBtn.title = 'Close (Esc)';
    closeBtn.setAttribute('aria-label', 'Close WordLens popup');
    closeBtn.addEventListener('click', () => this.hide());
    actions.appendChild(closeBtn);
    this.closeBtn = closeBtn;

    bar.appendChild(actions);
    shell.appendChild(bar);

    const body = document.createElement('div');
    body.className = 'wl-popup-body';
    shell.appendChild(body);

    shadow.appendChild(shell);
    this.shell = shell;
    this.body = body;

    (document.documentElement || document.body).appendChild(this.host);
    window.addEventListener('resize', this.onWindowReposition, { passive: true });
    window.addEventListener('scroll', this.onWindowReposition, { passive: true, capture: true });
  }

  public updateTheme(preference: ThemePreference): void {
    if (this.host) {
      applyThemeToElement(this.host, preference);
    }
    if (this.shell) {
      applyThemeToElement(this.shell, preference);
    }
  }

  public showLoading(query: string, rect: DOMRect, display: DisplaySettings): void {
    this.ensureMounted();
    if (!this.host || !this.body) {
      return;
    }
    if (
      !this.visible &&
      document.activeElement instanceof HTMLElement &&
      !this.host.contains(document.activeElement)
    ) {
      this.previouslyFocused = document.activeElement;
    }
    this.anchorRect = rect;
    this.anchorScrollX = window.scrollX;
    this.anchorScrollY = window.scrollY;
    this.visible = true;

    this.updateTheme(display.theme);
    renderLoadingView(this.body, query);
    this.host.style.display = 'block';
    this.reposition();
  }

  public showResult(result: LookupResult, rect: DOMRect | null, display: DisplaySettings): void {
    this.ensureMounted();
    if (!this.host || !this.body) {
      return;
    }
    if (rect) {
      this.anchorRect = rect;
      this.anchorScrollX = window.scrollX;
      this.anchorScrollY = window.scrollY;
    }
    this.visible = true;

    this.updateTheme(display.theme);
    renderLookupResult(this.body, result, {
      display,
      callbacks: this.callbacks,
    });
    this.host.style.display = 'block';
    this.reposition();
    // Move focus to close button for keyboard accessibility without scrolling the host page
    this.closeBtn?.focus({ preventScroll: true });
  }

  public reposition(): void {
    if (!this.host || !this.shell || !this.visible) {
      return;
    }
    const baseRect =
      this.anchorRect ?? new DOMRect(Math.max(16, window.innerWidth / 2 - 40), 60, 80, 20);

    // Adjust fixed coordinates as the page scrolls
    const dx = window.scrollX - this.anchorScrollX;
    const dy = window.scrollY - this.anchorScrollY;
    const shiftedAnchor = {
      left: baseRect.left - dx,
      right: baseRect.right - dx,
      top: baseRect.top - dy,
      bottom: baseRect.bottom - dy,
      width: baseRect.width,
    };

    const rect = this.shell.getBoundingClientRect();
    const width = rect.width || 340;
    const height = rect.height || 180;

    const pos = computePopupPosition(
      shiftedAnchor,
      width,
      height,
      window.innerWidth,
      window.innerHeight,
    );

    this.host.style.top = `${pos.top}px`;
    this.host.style.left = `${pos.left}px`;
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public isEventInside(target: EventTarget | null): boolean {
    return Boolean(this.host && target instanceof Node && this.host.contains(target));
  }

  public hide(): void {
    const wasVisible = this.visible;
    this.visible = false;
    if (this.host) {
      this.host.style.display = 'none';
    }
    if (wasVisible && this.previouslyFocused && document.contains(this.previouslyFocused)) {
      try {
        this.previouslyFocused.focus({ preventScroll: true });
      } catch {
        // Ignore if element is no longer focusable
      }
    }
    this.previouslyFocused = null;
  }

  public destroy(): void {
    window.removeEventListener('resize', this.onWindowReposition);
    window.removeEventListener('scroll', this.onWindowReposition, true);
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    this.shell = null;
    this.body = null;
    this.closeBtn = null;
    this.visible = false;
  }
}
