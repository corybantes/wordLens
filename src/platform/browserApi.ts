import browser from 'webextension-polyfill';
import type { KeyValueStorage } from '../core/cache';

declare const __WORDLENS_TARGET__: string | undefined;

interface ChromeSidePanelApi {
  open?: (options: { tabId?: number; windowId?: number }) => Promise<void>;
  setPanelBehavior?: (options: { openPanelOnActionClick: boolean }) => Promise<void>;
}

interface GlobalChromeLike {
  sidePanel?: ChromeSidePanelApi;
}

export function getTargetBrowser(): 'firefox' | 'chrome' | 'edge' {
  if (typeof __WORDLENS_TARGET__ === 'string') {
    if (__WORDLENS_TARGET__ === 'chrome' || __WORDLENS_TARGET__ === 'edge') {
      return __WORDLENS_TARGET__;
    }
  }
  return 'firefox';
}

export function hasFirefoxSidebarApi(): boolean {
  return (
    typeof browser !== 'undefined' &&
    typeof browser.sidebarAction !== 'undefined' &&
    typeof browser.sidebarAction.open === 'function'
  );
}

export function getChromeSidePanelApi(): ChromeSidePanelApi | undefined {
  const g = globalThis as unknown as { chrome?: GlobalChromeLike };
  return g.chrome?.sidePanel;
}

/**
 * Opens the browser sidebar synchronously within a user-gesture callback.
 * Must be invoked BEFORE any `await` statement so Firefox and Chromium preserve the user gesture token.
 */
export function openSidebarInUserGesture(tabId?: number, windowId?: number): boolean {
  try {
    if (hasFirefoxSidebarApi()) {
      void browser.sidebarAction.open().catch(() => {
        // Ignore if sidebar open fails outside gesture context
      });
      return true;
    }
    const sidePanel = getChromeSidePanelApi();
    if (sidePanel && typeof sidePanel.open === 'function') {
      if (typeof tabId === 'number') {
        void sidePanel.open({ tabId }).catch(() => {
          if (typeof windowId === 'number') {
            void sidePanel.open?.({ windowId }).catch(() => {});
          }
        });
        return true;
      }
      if (typeof windowId === 'number') {
        void sidePanel.open({ windowId }).catch(() => {});
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Attempts to open the extension toolbar popup synchronously within a user gesture.
 * Supported in Firefox and modern Chromium; returns false if unsupported.
 */
export function openToolbarPopupInUserGesture(): boolean {
  try {
    const actionApi = browser.action as unknown as { openPopup?: () => Promise<void> };
    if (actionApi && typeof actionApi.openPopup === 'function') {
      void actionApi.openPopup().catch(() => {});
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function createBrowserStorageAdapter(): KeyValueStorage {
  return {
    async get(key: string): Promise<unknown> {
      const result = await browser.storage.local.get(key);
      return result[key];
    },
    async set(key: string, value: unknown): Promise<void> {
      await browser.storage.local.set({ [key]: value });
    },
    async remove(key: string): Promise<void> {
      await browser.storage.local.remove(key);
    },
  };
}

export { browser };
