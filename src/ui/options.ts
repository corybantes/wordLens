import browser from 'webextension-polyfill';
import type { OfflineDictionaryStatus } from '../types/dictionary';
import type { CacheStats, RuntimeRequestMessage } from '../types/messages';
import type {
  DictionarySourceMode,
  OnlineProviderId,
  PresentationMode,
  ThemePreference,
  UserSettings,
} from '../types/settings';
import { applyThemeToElement, subscribeSystemThemeChanges } from './theme';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing element #${id}`);
  }
  return el as T;
}

const els = {
  enabled: byId<HTMLInputElement>('setting-enabled'),
  actKeyboard: byId<HTMLInputElement>('setting-act-keyboard'),
  actContext: byId<HTMLInputElement>('setting-act-context'),
  actIcon: byId<HTMLInputElement>('setting-act-icon'),
  presentation: byId<HTMLSelectElement>('setting-presentation'),
  theme: byId<HTMLSelectElement>('setting-theme'),
  maxDefs: byId<HTMLSelectElement>('setting-max-defs'),
  showPhonetics: byId<HTMLInputElement>('setting-show-phonetics'),
  showAudio: byId<HTMLInputElement>('setting-show-audio'),
  showExamples: byId<HTMLInputElement>('setting-show-examples'),
  showSynonyms: byId<HTMLInputElement>('setting-show-synonyms'),
  showAttribution: byId<HTMLInputElement>('setting-show-attribution'),
  dictSource: byId<HTMLSelectElement>('setting-dict-source'),
  onlineProvider: byId<HTMLSelectElement>('setting-online-provider'),
  resetDefaults: byId<HTMLButtonElement>('reset-defaults'),
  offlineState: byId<HTMLSpanElement>('offline-state'),
  offlineDataset: byId<HTMLSpanElement>('offline-dataset'),
  offlineWords: byId<HTMLSpanElement>('offline-words'),
  offlineSynsets: byId<HTMLSpanElement>('offline-synsets'),
  offlineVersion: byId<HTMLSpanElement>('offline-version'),
  offlineSha: byId<HTMLSpanElement>('offline-sha'),
  rebuildOffline: byId<HTMLButtonElement>('rebuild-offline'),
  importOfflineFile: byId<HTMLInputElement>('import-offline-file'),
  cacheCount: byId<HTMLSpanElement>('cache-count'),
  cacheBytes: byId<HTMLSpanElement>('cache-bytes'),
  clearCache: byId<HTMLButtonElement>('clear-cache'),
  toast: byId<HTMLDivElement>('toast'),
};

let toastTimer: number | null = null;

function showToast(message: string): void {
  els.toast.textContent = message;
  els.toast.style.display = 'block';
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    els.toast.style.display = 'none';
    toastTimer = null;
  }, 2600);
}

function send<T>(msg: RuntimeRequestMessage): Promise<T> {
  return browser.runtime.sendMessage(msg) as Promise<T>;
}

function renderSettings(settings: UserSettings): void {
  applyThemeToElement(document.documentElement, settings.display.theme);
  els.enabled.checked = settings.enabled;
  els.actKeyboard.checked = settings.activations.keyboard;
  els.actContext.checked = settings.activations.contextMenu;
  els.actIcon.checked = settings.activations.selectionIcon;
  els.presentation.value = settings.presentationMode;
  els.theme.value = settings.display.theme;
  els.maxDefs.value = String(settings.display.maxDefinitionsPerPos);
  els.showPhonetics.checked = settings.display.showPhonetics;
  els.showAudio.checked = settings.display.showAudio;
  els.showExamples.checked = settings.display.showExamples;
  els.showSynonyms.checked = settings.display.showSynonyms;
  els.showAttribution.checked = settings.display.showAttribution;
  els.dictSource.value = settings.dictionarySource;
  els.onlineProvider.value = settings.onlineProvider;
}

function renderOfflineStatus(status: OfflineDictionaryStatus): void {
  const labels: Record<OfflineDictionaryStatus['state'], string> = {
    ready: 'Ready (Verified)',
    'not-installed': 'Not installed yet (auto-installs on first use)',
    installing: 'Installing…',
    corrupted: `Corrupted: ${status.errorMessage ?? 'Click Rebuild'}`,
    'quota-exceeded': `Storage full: ${status.errorMessage ?? 'Free browser storage'}`,
    error: `Error: ${status.errorMessage ?? 'Unavailable'}`,
  };

  els.offlineState.textContent = labels[status.state];
  if (status.metadata) {
    els.offlineDataset.textContent = status.metadata.datasetName;
    els.offlineWords.textContent = status.metadata.wordCount.toLocaleString();
    els.offlineSynsets.textContent = status.metadata.synsetCount.toLocaleString();
    els.offlineVersion.textContent = status.metadata.version;
    els.offlineSha.textContent = `${status.metadata.sha256.slice(0, 16)}…`;
  } else {
    els.offlineDataset.textContent = 'WordNet 3.1 (Bundled)';
    els.offlineWords.textContent = '—';
    els.offlineSynsets.textContent = '—';
    els.offlineVersion.textContent = '—';
    els.offlineSha.textContent = '—';
  }
}

function renderCacheStats(stats: CacheStats): void {
  els.cacheCount.textContent = `${stats.entryCount} / ${stats.maxEntries}`;
  els.cacheBytes.textContent = `${(stats.estimatedBytes / 1024).toFixed(1)} KB`;
}

async function savePatch(patch: Partial<UserSettings>): Promise<void> {
  const { settings } = await send<{ settings: UserSettings }>({
    type: 'UPDATE_SETTINGS',
    patch,
  });
  renderSettings(settings);
  showToast('Settings saved');
}

function wireControls(): void {
  els.enabled.addEventListener('change', () => void savePatch({ enabled: els.enabled.checked }));

  els.actKeyboard.addEventListener(
    'change',
    () =>
      void savePatch({
        activations: {
          keyboard: els.actKeyboard.checked,
          contextMenu: els.actContext.checked,
          selectionIcon: els.actIcon.checked,
        },
      }),
  );

  els.actContext.addEventListener(
    'change',
    () =>
      void savePatch({
        activations: {
          keyboard: els.actKeyboard.checked,
          contextMenu: els.actContext.checked,
          selectionIcon: els.actIcon.checked,
        },
      }),
  );

  els.actIcon.addEventListener(
    'change',
    () =>
      void savePatch({
        activations: {
          keyboard: els.actKeyboard.checked,
          contextMenu: els.actContext.checked,
          selectionIcon: els.actIcon.checked,
        },
      }),
  );

  els.presentation.addEventListener(
    'change',
    () => void savePatch({ presentationMode: els.presentation.value as PresentationMode }),
  );

  els.dictSource.addEventListener(
    'change',
    () => void savePatch({ dictionarySource: els.dictSource.value as DictionarySourceMode }),
  );

  els.onlineProvider.addEventListener(
    'change',
    () => void savePatch({ onlineProvider: els.onlineProvider.value as OnlineProviderId }),
  );

  const saveDisplay = () =>
    void savePatch({
      display: {
        theme: els.theme.value as ThemePreference,
        maxDefinitionsPerPos: Number.parseInt(els.maxDefs.value, 10),
        showPhonetics: els.showPhonetics.checked,
        showAudio: els.showAudio.checked,
        showExamples: els.showExamples.checked,
        showSynonyms: els.showSynonyms.checked,
        showAttribution: els.showAttribution.checked,
      },
    });

  els.theme.addEventListener('change', saveDisplay);
  els.maxDefs.addEventListener('change', saveDisplay);
  els.showPhonetics.addEventListener('change', saveDisplay);
  els.showAudio.addEventListener('change', saveDisplay);
  els.showExamples.addEventListener('change', saveDisplay);
  els.showSynonyms.addEventListener('change', saveDisplay);
  els.showAttribution.addEventListener('change', saveDisplay);

  els.resetDefaults.addEventListener('click', () => {
    void (async () => {
      const { settings } = await send<{ settings: UserSettings }>({ type: 'RESET_SETTINGS' });
      renderSettings(settings);
      showToast('Settings restored to defaults');
    })();
  });

  els.clearCache.addEventListener('click', () => {
    void (async () => {
      await send({ type: 'CLEAR_CACHE' });
      const { stats } = await send<{ stats: CacheStats }>({ type: 'GET_CACHE_STATS' });
      renderCacheStats(stats);
      showToast('Online lookup cache cleared');
    })();
  });

  els.rebuildOffline.addEventListener('click', () => {
    void (async () => {
      els.rebuildOffline.disabled = true;
      els.offlineState.textContent = 'Rebuilding from bundled WordNet dataset…';
      try {
        const { status } = await send<{ status: OfflineDictionaryStatus }>({
          type: 'REBUILD_OFFLINE_DICT',
        });
        renderOfflineStatus(status);
        showToast(
          status.state === 'ready'
            ? 'Offline dictionary verified and rebuilt'
            : 'Offline dictionary rebuild failed',
        );
      } finally {
        els.rebuildOffline.disabled = false;
      }
    })();
  });

  els.importOfflineFile.addEventListener('change', () => {
    const file = els.importOfflineFile.files?.[0];
    if (!file) {
      return;
    }
    void (async () => {
      els.offlineState.textContent = `Importing ${file.name}…`;
      try {
        const jsonText = await file.text();
        const { status } = await send<{ status: OfflineDictionaryStatus }>({
          type: 'IMPORT_OFFLINE_DICT',
          jsonText,
        });
        renderOfflineStatus(status);
        showToast(
          status.state === 'ready'
            ? 'Offline dictionary updated successfully'
            : (status.errorMessage ?? 'Import failed'),
        );
      } finally {
        els.importOfflineFile.value = '';
      }
    })();
  });
}

async function init(): Promise<void> {
  wireControls();
  const [{ settings }, { status }, { stats }] = await Promise.all([
    send<{ settings: UserSettings }>({ type: 'GET_SETTINGS' }),
    send<{ status: OfflineDictionaryStatus }>({ type: 'GET_OFFLINE_STATUS' }),
    send<{ stats: CacheStats }>({ type: 'GET_CACHE_STATS' }),
  ]);

  renderSettings(settings);
  renderOfflineStatus(status);
  renderCacheStats(stats);
}

subscribeSystemThemeChanges(() => {
  if (els.theme.value === 'system') {
    applyThemeToElement(document.documentElement, 'system');
  }
});

void init();
