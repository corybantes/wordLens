import {
  ContextMenuManager,
  createBrowserContextMenusAdapter,
  WORDLENS_CONTEXT_MENU_ID,
} from './contextMenuManager';
import { LookupCache } from '../core/cache';
import { DictionaryService } from '../core/dictionaryService';
import {
  isExtensionPageSender,
  isPrivilegedRuntimeMessage,
  validateRuntimeRequestMessage,
} from '../core/messageValidator';
import { SettingsStore, SETTINGS_STORAGE_KEY } from '../core/settingsStore';
import {
  browser,
  createBrowserStorageAdapter,
  openSidebarInUserGesture,
  openToolbarPopupInUserGesture,
} from '../platform/browserApi';
import { classifyTabUrl } from '../platform/restrictedPages';
import { FreeDictionaryApiProvider } from '../providers/freeDictionaryApi';
import { FreeDictionaryComProvider } from '../providers/freeDictionaryCom';
import { createExtensionBundleLoader, OfflineDictionaryDatabase } from '../providers/offlineDb';
import { OfflineWordNetProvider } from '../providers/offlineWordNet';
import type { LookupResult } from '../types/dictionary';
import type {
  ActivationTrigger,
  LastLookupState,
  SidebarBroadcastMessage,
  TabMessage,
} from '../types/messages';
import { DEFAULT_SETTINGS, type UserSettings } from '../types/settings';

const CONTEXT_MENU_ID = WORDLENS_CONTEXT_MENU_ID;
const LAST_LOOKUP_STORAGE_KEY = 'wordlens_last_lookup_v1';

const storageAdapter = createBrowserStorageAdapter();
const settingsStore = new SettingsStore(storageAdapter);
const lookupCache = new LookupCache({ storage: storageAdapter });
const contextMenuManager = new ContextMenuManager({
  adapter: createBrowserContextMenusAdapter(browser.contextMenus, browser.runtime),
});

const offlineDb = new OfflineDictionaryDatabase({
  loader: createExtensionBundleLoader((assetPath) => browser.runtime.getURL(assetPath)),
});

const offlineProvider = new OfflineWordNetProvider(offlineDb);
const onlineProviders = {
  'free-dictionary-api': new FreeDictionaryApiProvider(),
  'freedictionaryapi-com': new FreeDictionaryComProvider(),
};

const dictionaryService = new DictionaryService({
  onlineProviders,
  offlineProvider,
  cache: lookupCache,
  getSettings: () => settingsStore.get(),
});

// Keep an in-memory snapshot of settings so user-gesture callbacks (contextMenus, commands)
// can call sidebarAction.open() / sidePanel.open() synchronously BEFORE any await.
let cachedSettings: UserSettings = { ...DEFAULT_SETTINGS };
let lastLookupState: LastLookupState | null = null;
let panelLookupSeq = 0;

async function hydrateSettingsSnapshot(): Promise<UserSettings> {
  cachedSettings = await settingsStore.get();
  return cachedSettings;
}

async function syncSettingsAndContextMenu(): Promise<UserSettings> {
  const settings = await hydrateSettingsSnapshot();
  await syncContextMenu(settings);
  return settings;
}

async function syncContextMenu(settings: UserSettings): Promise<void> {
  const shouldExist = settings.enabled && settings.activations.contextMenu;
  try {
    await contextMenuManager.sync(shouldExist);
  } catch {
    // Detailed error already logged by ContextMenuManager; do not crash lifecycle handlers
  }
}

async function broadcastSettingsToTabs(settings: UserSettings): Promise<void> {
  try {
    const tabs = await browser.tabs.query({});
    const message: TabMessage = { type: 'CONTENT_SETTINGS_UPDATED', settings };
    await Promise.allSettled(
      tabs
        .filter((t) => typeof t.id === 'number')
        .map((t) => browser.tabs.sendMessage(t.id!, message)),
    );
  } catch {
    // Some tabs cannot receive messages; safely ignored
  }
}

async function setAndBroadcastLastLookup(state: LastLookupState): Promise<void> {
  lastLookupState = state;
  try {
    await browser.storage.local.set({ [LAST_LOOKUP_STORAGE_KEY]: state });
  } catch {
    // Non-fatal
  }

  const broadcast: SidebarBroadcastMessage = {
    type: 'LAST_LOOKUP_UPDATED',
    state,
  };
  try {
    await browser.runtime.sendMessage(broadcast);
  } catch {
    // No sidebar or popup currently open; expected
  }
}

async function getPersistedLastLookup(): Promise<LastLookupState | null> {
  if (lastLookupState) {
    return lastLookupState;
  }
  try {
    const res = await browser.storage.local.get(LAST_LOOKUP_STORAGE_KEY);
    const saved = res[LAST_LOOKUP_STORAGE_KEY] as LastLookupState | undefined;
    if (saved && typeof saved === 'object') {
      lastLookupState = saved;
      return saved;
    }
  } catch {
    // Ignore
  }
  return null;
}

async function flashBadge(text: string, color = '#2563EB'): Promise<void> {
  try {
    await browser.action.setBadgeBackgroundColor({ color });
    await browser.action.setBadgeText({ text });
    setTimeout(() => {
      void browser.action.setBadgeText({ text: '' }).catch(() => {});
    }, 3500);
  } catch {
    // Badge API optional
  }
}

async function sendTabMessageSafe(tabId: number, message: TabMessage): Promise<boolean> {
  try {
    await browser.tabs.sendMessage(tabId, message);
    return true;
  } catch {
    return false;
  }
}

async function tryInjectAndReadSelection(tabId: number): Promise<string | null> {
  try {
    const results = await browser.scripting.executeScript({
      target: { tabId },
      func: () => window.getSelection()?.toString() ?? '',
    });
    const first = results[0];
    return typeof first?.result === 'string' ? first.result : null;
  } catch {
    return null;
  }
}

async function executeLookupForPanel(
  rawText: string,
  trigger: ActivationTrigger,
  fallbackNotice?: string,
): Promise<LookupResult> {
  const seq = ++panelLookupSeq;
  const queryPreview = rawText.trim().slice(0, 80);
  await setAndBroadcastLastLookup({
    query: queryPreview,
    loading: true,
    trigger,
    timestamp: Date.now(),
    fallbackNotice,
  });

  const result = await dictionaryService.lookup(rawText);

  // Drop stale out-of-order response if a newer lookup started while this one was in flight
  if (seq === panelLookupSeq) {
    await setAndBroadcastLastLookup({
      query: queryPreview,
      loading: false,
      result,
      trigger,
      timestamp: Date.now(),
      fallbackNotice,
    });
  }

  return result;
}

// ============================================================================
// Lifecycle Hooks
// ============================================================================
browser.runtime.onInstalled.addListener(() => {
  void (async () => {
    await syncSettingsAndContextMenu();
    // Pre-install bundled offline WordNet dataset into IndexedDB in the background
    await offlineDb.ensureInstalled();
  })();
});

browser.runtime.onStartup.addListener(() => {
  void syncSettingsAndContextMenu();
});

// Keep settings snapshot warm whenever the service worker/event page wakes up
// without redundantly recreating persistent Chrome context menus.
void hydrateSettingsSnapshot();

browser.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[SETTINGS_STORAGE_KEY]) {
    void (async () => {
      const prevMenuActive = cachedSettings.enabled && cachedSettings.activations.contextMenu;
      const next = await hydrateSettingsSnapshot();
      const nextMenuActive = next.enabled && next.activations.contextMenu;
      if (prevMenuActive !== nextMenuActive) {
        await syncContextMenu(next);
      }
    })();
  }
});

// ============================================================================
// Activation 1: Context Menu ("Define selection")
// ============================================================================
browser.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID) {
    return;
  }
  if (!cachedSettings.enabled || !cachedSettings.activations.contextMenu) {
    return;
  }

  const selectionText = typeof info.selectionText === 'string' ? info.selectionText : '';
  const tabId = tab?.id;
  const windowId = tab?.windowId;
  const pageInfo = classifyTabUrl(tab?.url);
  const mode = cachedSettings.presentationMode;

  // CRITICAL: Open sidebar or popup synchronously inside the user gesture BEFORE any await!
  const mustFallbackFromFloating = mode === 'floating' && !pageInfo.canInjectContentScript;
  let openedPanel = false;
  let fallbackNotice: string | undefined;

  if (mode === 'sidebar' || mustFallbackFromFloating) {
    openedPanel = openSidebarInUserGesture(tabId, windowId);
    if (mustFallbackFromFloating) {
      fallbackNotice = pageInfo.isPdfDocument
        ? 'Floating popups are restricted inside the built-in PDF viewer — displayed in WordLens panel instead.'
        : 'Floating popups are unavailable on this browser page — displayed in WordLens panel instead.';
    }
  } else if (mode === 'popup') {
    openedPanel = openToolbarPopupInUserGesture();
  }

  void (async () => {
    const latest = await settingsStore.get();
    cachedSettings = latest;
    if (!latest.enabled || !latest.activations.contextMenu) {
      return;
    }

    if (mode === 'floating' && !mustFallbackFromFloating && typeof tabId === 'number') {
      const sentLoading = await sendTabMessageSafe(tabId, {
        type: 'CONTENT_SHOW_LOADING',
        query: selectionText.trim().slice(0, 60),
      });

      const result = await dictionaryService.lookup(selectionText);
      await setAndBroadcastLastLookup({
        query: selectionText.trim(),
        loading: false,
        result,
        trigger: 'context-menu',
        timestamp: Date.now(),
      });

      if (sentLoading) {
        const sentResult = await sendTabMessageSafe(tabId, {
          type: 'CONTENT_SHOW_RESULT',
          result,
        });
        if (sentResult) {
          return;
        }
      }

      // Unexpected restricted page (e.g. PDF served without .pdf suffix): notify user via badge
      await flashBadge('1');
      return;
    }

    await executeLookupForPanel(selectionText, 'context-menu', fallbackNotice);
    if (!openedPanel) {
      await flashBadge('1');
    }
  })();
});

// ============================================================================
// Activation 2: Keyboard Shortcut ("define-selection" -> Alt+Shift+D)
// ============================================================================
browser.commands.onCommand.addListener((command, tab) => {
  if (command !== 'define-selection') {
    return;
  }
  if (!cachedSettings.enabled || !cachedSettings.activations.keyboard) {
    return;
  }

  const mode = cachedSettings.presentationMode;
  const pageInfo = classifyTabUrl(tab?.url);
  const mustFallbackFromFloating = mode === 'floating' && !pageInfo.canInjectContentScript;

  // Open sidebar/popup synchronously while user gesture token is valid
  let openedPanel = false;
  if (mode === 'sidebar' || mustFallbackFromFloating) {
    openedPanel = openSidebarInUserGesture(tab?.id, tab?.windowId);
  } else if (mode === 'popup') {
    openedPanel = openToolbarPopupInUserGesture();
  }

  void (async () => {
    const latest = await settingsStore.get();
    cachedSettings = latest;
    if (!latest.enabled || !latest.activations.keyboard) {
      return;
    }

    let activeTab = tab;
    if (!activeTab?.id) {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      activeTab = tabs[0];
    }

    const tabId = activeTab?.id;
    const activePageInfo = classifyTabUrl(activeTab?.url);

    // If page blocks content scripts (such as Firefox's built-in PDF.js viewer or about:*),
    // keyboard shortcuts cannot read the DOM selection directly.
    if (!activePageInfo.canInjectContentScript || typeof tabId !== 'number') {
      const pdfGuidance = activePageInfo.isPdfDocument
        ? 'Browser security blocks keyboard scripts inside the built-in PDF viewer. Right-click selected text and choose "Define selection", or type a word below.'
        : 'WordLens cannot read text selections on browser-restricted pages. Use the search box below to look up any English word.';
      await setAndBroadcastLastLookup({
        query: '',
        loading: false,
        trigger: 'keyboard',
        timestamp: Date.now(),
        fallbackNotice: pdfGuidance,
      });
      if (!openedPanel) {
        await flashBadge('!');
      }
      return;
    }

    // Try triggering via already-loaded content script
    try {
      const response = (await browser.tabs.sendMessage(tabId, {
        type: 'CONTENT_TRIGGER_LOOKUP',
        trigger: 'keyboard',
      } satisfies TabMessage)) as
        { ok?: boolean; text?: string; handledInContent?: boolean } | undefined;

      if (response?.handledInContent) {
        return;
      }

      if (typeof response?.text === 'string' && response.text.trim()) {
        await executeLookupForPanel(response.text, 'keyboard');
        if (!openedPanel && mode !== 'floating') {
          await flashBadge('1');
        }
        return;
      }
    } catch {
      // Content script might not be loaded yet on a tab open before install; try activeTab scripting
    }

    const extracted = await tryInjectAndReadSelection(tabId);
    if (extracted && extracted.trim()) {
      await executeLookupForPanel(extracted, 'keyboard');
      if (!openedPanel) {
        await flashBadge('1');
      }
    } else {
      await executeLookupForPanel('', 'keyboard');
    }
  })();
});

// ============================================================================
// Runtime Messaging API (Validated)
// ============================================================================
browser.runtime.onMessage.addListener(
  (rawMessage: unknown, sender: browser.Runtime.MessageSender) => {
    const msg = validateRuntimeRequestMessage(rawMessage);
    if (!msg) {
      return undefined;
    }

    // Enforce sender-origin boundary: privileged mutations only allowed from extension pages
    if (isPrivilegedRuntimeMessage(msg.type)) {
      const extBaseUrl = browser.runtime.getURL('');
      if (!isExtensionPageSender(sender, browser.runtime.id, extBaseUrl)) {
        return Promise.reject(new Error('Unauthorized sender for privileged WordLens action.'));
      }
    }

    switch (msg.type) {
      case 'LOOKUP_TEXT': {
        // Open sidebar/popup synchronously BEFORE any await when selection-icon targets a panel
        let openedPanel = false;
        const selectionIconToPanel =
          msg.trigger === 'selection-icon' && cachedSettings.presentationMode !== 'floating';
        if (selectionIconToPanel) {
          if (cachedSettings.presentationMode === 'sidebar') {
            openedPanel = openSidebarInUserGesture(sender.tab?.id, sender.tab?.windowId);
          } else if (cachedSettings.presentationMode === 'popup') {
            openedPanel = openToolbarPopupInUserGesture();
          }
        }

        return (async () => {
          if (selectionIconToPanel) {
            const result = await executeLookupForPanel(msg.text, msg.trigger);
            if (!openedPanel) {
              await flashBadge('1');
            }
            return result;
          }

          const seq = ++panelLookupSeq;
          const result = await dictionaryService.lookup(msg.text);
          if (seq === panelLookupSeq) {
            await setAndBroadcastLastLookup({
              query: msg.text.trim(),
              loading: false,
              result,
              trigger: msg.trigger,
              timestamp: Date.now(),
            });
          }
          return result;
        })();
      }

      case 'GET_SETTINGS': {
        return settingsStore.get().then((settings) => {
          cachedSettings = settings;
          return { settings };
        });
      }

      case 'UPDATE_SETTINGS': {
        return (async () => {
          const settings = await settingsStore.update(msg.patch);
          cachedSettings = settings;
          await syncContextMenu(settings);
          await broadcastSettingsToTabs(settings);
          return { settings };
        })();
      }

      case 'RESET_SETTINGS': {
        return (async () => {
          const settings = await settingsStore.reset();
          cachedSettings = settings;
          await syncContextMenu(settings);
          await broadcastSettingsToTabs(settings);
          return { settings };
        })();
      }

      case 'GET_LAST_LOOKUP': {
        return getPersistedLastLookup().then((state) => ({ state }));
      }

      case 'GET_CACHE_STATS': {
        return lookupCache.getStats().then((stats) => ({ stats }));
      }

      case 'CLEAR_CACHE': {
        return lookupCache.clear().then(() => ({ cleared: true as const }));
      }

      case 'GET_OFFLINE_STATUS': {
        return offlineDb.verifyIntegrity().then((status) => ({ status }));
      }

      case 'REBUILD_OFFLINE_DICT': {
        return offlineDb.installFromBundle().then((status) => ({ status }));
      }

      case 'IMPORT_OFFLINE_DICT': {
        return (async () => {
          try {
            const status = await offlineDb.installFromJsonText(msg.jsonText);
            return { status };
          } catch (err) {
            return {
              status: {
                state: 'error' as const,
                errorMessage:
                  err instanceof Error ? err.message : 'Failed to import offline dictionary file.',
              },
            };
          }
        })();
      }

      case 'OPEN_OPTIONS': {
        return browser.runtime.openOptionsPage().then(() => ({ opened: true as const }));
      }

      case 'OPEN_SIDEBAR_WITH_TEXT': {
        const opened = openSidebarInUserGesture(sender.tab?.id, sender.tab?.windowId);
        return executeLookupForPanel(msg.text, 'manual').then(() => ({ ok: opened }));
      }
    }
  },
);
