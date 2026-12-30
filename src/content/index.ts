import browser from 'webextension-polyfill';
import { validateTabMessage } from '../core/messageValidator';
import { isEligibleForSelectionIcon } from '../core/textNormalizer';
import type { LookupResult } from '../types/dictionary';
import type { ActivationTrigger, RuntimeRequestMessage } from '../types/messages';
import { DEFAULT_SETTINGS, type UserSettings } from '../types/settings';
import { subscribeSystemThemeChanges } from '../ui/theme';
import { FloatingPopupController } from './floatingPopup';
import { SelectionIconController } from './selectionIcon';

declare global {
  interface Window {
    __WORDLENS_CONTENT_INITIALIZED__?: boolean;
  }
}

const SENSITIVE_AUTOCOMPLETE_RE = /(?:password|cc-number|cc-csc|cc-exp|one-time-code|credit-card)/i;

function isSensitiveFormField(el: Element | null): boolean {
  if (!el) {
    return false;
  }
  if (el instanceof HTMLInputElement) {
    const type = el.type.toLowerCase();
    if (
      type === 'password' ||
      type === 'email' ||
      type === 'tel' ||
      type === 'url' ||
      type === 'number' ||
      type === 'hidden'
    ) {
      return true;
    }
  }
  const ac = el.getAttribute('autocomplete');
  if (ac && SENSITIVE_AUTOCOMPLETE_RE.test(ac)) {
    return true;
  }
  return false;
}

function getActiveSelectionInfo(): { text: string; rect: DOMRect } | null {
  const active = document.activeElement;
  if (isSensitiveFormField(active)) {
    return null;
  }

  // Only read selections from non-sensitive text/search inputs and textareas
  if (
    (active instanceof HTMLInputElement &&
      ['text', 'search'].includes(active.type.toLowerCase())) ||
    active instanceof HTMLTextAreaElement
  ) {
    const start = active.selectionStart ?? 0;
    const end = active.selectionEnd ?? 0;
    if (end > start) {
      const text = active.value.slice(start, end);
      return { text, rect: active.getBoundingClientRect() };
    }
  }

  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return null;
  }

  const text = selection.toString();
  if (!text.trim()) {
    return null;
  }

  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    const rects = range.getClientRects();
    if (rects.length > 0 && rects[0]) {
      return { text, rect: rects[0] };
    }
    return { text, rect: new DOMRect(window.innerWidth / 2 - 40, 80, 80, 20) };
  }

  return { text, rect };
}

async function sendRuntimeMessage<T>(message: RuntimeRequestMessage): Promise<T> {
  return browser.runtime.sendMessage(message) as Promise<T>;
}

function initContentScript(): void {
  if (window.__WORDLENS_CONTENT_INITIALIZED__) {
    return;
  }
  window.__WORDLENS_CONTENT_INITIALIZED__ = true;

  let settings: UserSettings = { ...DEFAULT_SETTINGS };
  let lastAnchorRect: DOMRect | null = null;
  let selectionDebounceTimer: number | null = null;
  let floatingLookupSeq = 0;

  const popup = new FloatingPopupController({
    onLookupWord: (word) => {
      void performFloatingLookup(word, 'manual', lastAnchorRect);
    },
    onOpenSettings: () => {
      void sendRuntimeMessage({ type: 'OPEN_OPTIONS' }).catch(() => {});
    },
  });

  const selectionIcon = new SelectionIconController((selectedText, rect) => {
    lastAnchorRect = rect;
    if (settings.presentationMode === 'floating') {
      void performFloatingLookup(selectedText, 'selection-icon', rect);
    } else {
      void sendRuntimeMessage({
        type: 'LOOKUP_TEXT',
        text: selectedText,
        trigger: 'selection-icon',
      }).catch(() => {});
    }
  });

  async function loadSettings(): Promise<void> {
    try {
      const response = await sendRuntimeMessage<{ settings: UserSettings }>({
        type: 'GET_SETTINGS',
      });
      if (response?.settings) {
        settings = response.settings;
      }
    } catch {
      // Fall back to default settings if background is waking up
    }
  }

  async function performFloatingLookup(
    rawText: string,
    trigger: ActivationTrigger,
    rect: DOMRect | null,
  ): Promise<void> {
    const seq = ++floatingLookupSeq;
    const anchor =
      rect ?? getActiveSelectionInfo()?.rect ?? new DOMRect(window.innerWidth / 2 - 40, 80, 80, 20);
    lastAnchorRect = anchor;

    selectionIcon.hide();
    popup.showLoading(rawText.trim().slice(0, 60), anchor, settings.display);

    try {
      const result = await sendRuntimeMessage<LookupResult>({
        type: 'LOOKUP_TEXT',
        text: rawText,
        trigger,
      });
      if (seq !== floatingLookupSeq) {
        return;
      }
      popup.showResult(result, anchor, settings.display);
    } catch (err) {
      if (seq !== floatingLookupSeq) {
        return;
      }
      popup.showResult(
        {
          ok: false,
          query: rawText.trim(),
          code: 'PROVIDER_ERROR',
          message:
            err instanceof Error
              ? err.message
              : 'Could not communicate with WordLens background service.',
        },
        anchor,
        settings.display,
      );
    }
  }

  function evaluateSelectionIcon(): void {
    if (!settings.enabled || !settings.activations.selectionIcon) {
      selectionIcon.hide();
      return;
    }

    const info = getActiveSelectionInfo();
    if (!info || !isEligibleForSelectionIcon(info.text)) {
      selectionIcon.hide();
      return;
    }

    selectionIcon.show(info.text, info.rect, settings.display.theme);
  }

  function scheduleIconEvaluation(): void {
    if (selectionDebounceTimer !== null) {
      window.clearTimeout(selectionDebounceTimer);
    }
    selectionDebounceTimer = window.setTimeout(() => {
      selectionDebounceTimer = null;
      evaluateSelectionIcon();
    }, 90);
  }

  // Event listeners: strictly local until user explicitly clicks the icon or invokes a shortcut/menu
  document.addEventListener('mouseup', (event) => {
    if (popup.isEventInside(event.target) || selectionIcon.isEventInside(event.target)) {
      return;
    }
    scheduleIconEvaluation();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (popup.isVisible()) {
        event.preventDefault();
        popup.hide();
      }
      selectionIcon.hide();
    }
  });

  document.addEventListener('keyup', (event) => {
    if (event.key === 'Escape') {
      popup.hide();
      selectionIcon.hide();
      return;
    }
    if (event.shiftKey || event.key.startsWith('Arrow')) {
      scheduleIconEvaluation();
    }
  });

  document.addEventListener('mousedown', (event) => {
    if (popup.isVisible() && !popup.isEventInside(event.target)) {
      popup.hide();
    }
    if (!selectionIcon.isEventInside(event.target)) {
      selectionIcon.hide();
    }
  });

  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) {
      selectionIcon.hide();
    }
  });

  window.addEventListener(
    'scroll',
    () => {
      selectionIcon.hide();
    },
    { passive: true },
  );

  // Listen for validated messages from background script
  browser.runtime.onMessage.addListener((rawMessage: unknown) => {
    const msg = validateTabMessage(rawMessage);
    if (!msg) {
      return undefined;
    }

    switch (msg.type) {
      case 'CONTENT_SETTINGS_UPDATED': {
        settings = msg.settings;
        popup.updateTheme(settings.display.theme);
        selectionIcon.updateTheme(settings.display.theme);
        if (!settings.enabled || !settings.activations.selectionIcon) {
          selectionIcon.hide();
        }
        if (!settings.enabled) {
          popup.hide();
        }
        return Promise.resolve({ ok: true });
      }

      case 'CONTENT_TRIGGER_LOOKUP': {
        const info = getActiveSelectionInfo();
        const text = msg.text ?? info?.text ?? '';
        const rect = info?.rect ?? lastAnchorRect;
        if (settings.presentationMode === 'floating') {
          void performFloatingLookup(text, msg.trigger, rect);
          return Promise.resolve({ ok: true, text, handledInContent: true });
        }
        return Promise.resolve({ ok: true, text, handledInContent: false });
      }

      case 'CONTENT_SHOW_LOADING': {
        const info = getActiveSelectionInfo();
        const rect =
          info?.rect ?? lastAnchorRect ?? new DOMRect(window.innerWidth / 2 - 40, 80, 80, 20);
        lastAnchorRect = rect;
        selectionIcon.hide();
        popup.showLoading(msg.query, rect, settings.display);
        return Promise.resolve({ ok: true });
      }

      case 'CONTENT_SHOW_RESULT': {
        const info = getActiveSelectionInfo();
        const rect = info?.rect ?? lastAnchorRect;
        selectionIcon.hide();
        popup.showResult(msg.result, rect, settings.display);
        return Promise.resolve({ ok: true });
      }
    }
  });

  subscribeSystemThemeChanges(() => {
    if (settings.display.theme === 'system') {
      popup.updateTheme('system');
      selectionIcon.updateTheme('system');
    }
  });

  void loadSettings();
}

initContentScript();
