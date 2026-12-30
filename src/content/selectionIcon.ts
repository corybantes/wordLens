import type { ThemePreference } from '../types/settings';
import { applyThemeToElement } from '../ui/theme';

const ICON_HOST_ID = 'wordlens-selection-icon-host';

const ICON_STYLES = `
:host {
  all: initial;
  position: fixed;
  z-index: 2147483646;
  pointer-events: auto;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

.wl-trigger-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: 8px;
  border: 1px solid rgba(37, 99, 235, 0.35);
  background: #2563eb;
  color: #ffffff;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.22);
  cursor: pointer;
  transition: transform 0.1s ease, background-color 0.12s ease;
}

:host([data-theme='dark']) .wl-trigger-btn {
  background: #3b82f6;
  border-color: rgba(147, 197, 253, 0.45);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
}

.wl-trigger-btn:hover {
  background: #1d4ed8;
  transform: translateY(-1px);
}

.wl-trigger-btn:focus-visible {
  outline: 2px solid #93c5fd;
  outline-offset: 2px;
}

.wl-trigger-svg {
  width: 17px;
  height: 17px;
  display: block;
}

@media (prefers-reduced-motion: reduce) {
  .wl-trigger-btn {
    transition: none;
  }
  .wl-trigger-btn:hover {
    transform: none;
  }
}
`;

export function computeIconPosition(
  rect: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>,
  viewportWidth: number,
  viewportHeight: number,
  iconSize = 30,
  gap = 8,
): { top: number; left: number } {
  // Position neatly above-right or below-right of selection without covering selected text
  let left = Math.min(rect.right + gap, viewportWidth - iconSize - gap);
  left = Math.max(gap, left);

  let top = rect.top - iconSize - 6;
  if (top < gap) {
    top = rect.bottom + 6;
  }
  if (top + iconSize > viewportHeight - gap) {
    top = Math.max(gap, viewportHeight - iconSize - gap);
  }

  return { top: Math.round(top), left: Math.round(left) };
}

export class SelectionIconController {
  private host: HTMLElement | null = null;
  private currentText = '';
  private currentRect: DOMRect | null = null;
  private readonly onTrigger: (text: string, rect: DOMRect) => void;

  constructor(onTrigger: (text: string, rect: DOMRect) => void) {
    this.onTrigger = onTrigger;
  }

  public show(text: string, rect: DOMRect, theme: ThemePreference): void {
    this.currentText = text;
    this.currentRect = rect;

    if (!this.host) {
      this.host = document.createElement('div');
      this.host.id = ICON_HOST_ID;
      const shadow = this.host.attachShadow({ mode: 'open' });

      const style = document.createElement('style');
      style.textContent = ICON_STYLES;
      shadow.appendChild(style);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wl-trigger-btn';
      btn.title = 'Define with WordLens';
      btn.setAttribute('aria-label', 'Define selected text with WordLens');

      // Safe static SVG magnifying-glass icon created via SVG namespace
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2.3');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.classList.add('wl-trigger-svg');

      const circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '11');
      circle.setAttribute('cy', '11');
      circle.setAttribute('r', '7');
      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', '16.65');
      line.setAttribute('y1', '16.65');
      line.setAttribute('x2', '21');
      line.setAttribute('y2', '21');
      svg.appendChild(circle);
      svg.appendChild(line);
      btn.appendChild(svg);

      // Prevent mousedown from collapsing the user's text selection
      btn.addEventListener('mousedown', (event) => {
        event.preventDefault();
        event.stopPropagation();
      });

      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const selected = this.currentText;
        const anchor = this.currentRect;
        this.hide();
        if (selected && anchor) {
          this.onTrigger(selected, anchor);
        }
      });

      shadow.appendChild(btn);
      (document.documentElement || document.body).appendChild(this.host);
    }

    applyThemeToElement(this.host, theme);
    const pos = computeIconPosition(rect, window.innerWidth, window.innerHeight);
    this.host.style.top = `${pos.top}px`;
    this.host.style.left = `${pos.left}px`;
    this.host.style.display = 'block';
  }

  public updateTheme(theme: ThemePreference): void {
    if (this.host) {
      applyThemeToElement(this.host, theme);
    }
  }

  public hide(): void {
    this.currentText = '';
    this.currentRect = null;
    if (this.host) {
      this.host.style.display = 'none';
    }
  }

  public isEventInside(target: EventTarget | null): boolean {
    return Boolean(this.host && target instanceof Node && this.host.contains(target));
  }

  public destroy(): void {
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
  }
}
