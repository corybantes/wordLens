import browser from 'webextension-polyfill';
import { SETTINGS_STORAGE_KEY } from '../core/settingsStore';
import type { LookupResult, OfflineDictionaryStatus } from '../types/dictionary';
import type {
  LastLookupState,
  RuntimeRequestMessage,
  SidebarBroadcastMessage,
} from '../types/messages';
import { DEFAULT_SETTINGS, type UserSettings } from '../types/settings';
import { renderIdleView, renderLoadingView, renderLookupResult } from './definitionView';
import { applyThemeToElement, subscribeSystemThemeChanges } from './theme';

const openOptionsBtn = document.getElementById('open-options') as HTMLButtonElement;
const searchForm = document.getElementById('search-form') as HTMLFormElement;
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const resultContainer = document.getElementById('result-container') as HTMLElement;
const sidebarModeEl = document.getElementById('sidebar-mode') as HTMLSpanElement;
const sidebarOfflineEl = document.getElementById('sidebar-offline') as HTMLSpanElement;

let currentSettings: UserSettings = { ...DEFAULT_SETTINGS };
let currentLookupState: LastLookupState | null = null;

function send<T>(msg: RuntimeRequestMessage): Promise<T> {
  return browser.runtime.sendMessage(msg) as Promise<T>;
}

function applySettings(settings: UserSettings): void {
  currentSettings = settings;
  applyThemeToElement(document.documentElement, settings.display.theme);
  sidebarModeEl.textContent = `Source: ${settings.dictionarySource}`;
}

function renderState(state: LastLookupState | null): void {
  currentLookupState = state;
  if (!state) {
    renderIdleView(
      resultContainer,
      'Select text on a webpage or PDF, right-click "Define selection" (or press Alt+Shift+D on webpages), or search above.',
    );
    return;
  }

  if (state.query) {
    searchInput.value = state.query;
  }

  if (state.loading) {
    renderLoadingView(resultContainer, state.query || 'word');
    return;
  }

  if (state.result) {
    renderLookupResult(resultContainer, state.result, {
      display: currentSettings.display,
      fallbackNotice: state.fallbackNotice,
      callbacks: {
        onLookupWord: (word) => {
          searchInput.value = word;
          void runManualLookup(word);
        },
        onOpenSettings: () => {
          void send({ type: 'OPEN_OPTIONS' });
        },
      },
    });
    return;
  }

  renderIdleView(resultContainer, state.fallbackNotice);
}

async function runManualLookup(rawText: string): Promise<void> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    renderLookupResult(resultContainer, {
      ok: false,
      query: '',
      code: 'EMPTY_INPUT',
      message: 'Enter an English word or short phrase to define.',
    });
    searchInput.focus();
    return;
  }
  renderLoadingView(resultContainer, trimmed);
  const result = await send<LookupResult>({
    type: 'LOOKUP_TEXT',
    text: trimmed,
    trigger: 'manual',
  });
  currentLookupState = {
    query: trimmed,
    loading: false,
    result,
    trigger: 'manual',
    timestamp: Date.now(),
  };
  renderLookupResult(resultContainer, result, {
    display: currentSettings.display,
    callbacks: {
      onLookupWord: (word) => {
        searchInput.value = word;
        void runManualLookup(word);
      },
      onOpenSettings: () => {
        void send({ type: 'OPEN_OPTIONS' });
      },
    },
  });
}

openOptionsBtn.addEventListener('click', () => {
  void send({ type: 'OPEN_OPTIONS' });
});

searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void runManualLookup(searchInput.value);
});

browser.runtime.onMessage.addListener((raw: unknown) => {
  if (
    raw &&
    typeof raw === 'object' &&
    (raw as SidebarBroadcastMessage).type === 'LAST_LOOKUP_UPDATED'
  ) {
    renderState((raw as SidebarBroadcastMessage).state);
  }
});

browser.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[SETTINGS_STORAGE_KEY]) {
    void send<{ settings: UserSettings }>({ type: 'GET_SETTINGS' }).then(({ settings }) => {
      applySettings(settings);
      if (currentLookupState) {
        renderState(currentLookupState);
      }
    });
  }
});

async function init(): Promise<void> {
  const [{ settings }, { state }, { status }] = await Promise.all([
    send<{ settings: UserSettings }>({ type: 'GET_SETTINGS' }),
    send<{ state: LastLookupState | null }>({ type: 'GET_LAST_LOOKUP' }),
    send<{ status: OfflineDictionaryStatus }>({ type: 'GET_OFFLINE_STATUS' }),
  ]);

  applySettings(settings);
  renderState(state);

  if (status.state === 'ready' && status.metadata) {
    sidebarOfflineEl.textContent = `Offline: ${status.metadata.wordCount.toLocaleString()} words`;
  } else {
    sidebarOfflineEl.textContent = `Offline: ${status.state}`;
  }
}

subscribeSystemThemeChanges(() => {
  if (currentSettings.display.theme === 'system') {
    applyThemeToElement(document.documentElement, 'system');
  }
});

void init();
