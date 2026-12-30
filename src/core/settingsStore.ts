import type { KeyValueStorage } from './cache';
import { sanitizeSettingsPatch } from './messageValidator';
import { DEFAULT_SETTINGS, type UserSettings } from '../types/settings';

export const SETTINGS_STORAGE_KEY = 'wordlens_settings_v1';

export function mergeSettings(
  base: UserSettings,
  patch?: Partial<UserSettings> | null,
): UserSettings {
  if (!patch) {
    return {
      ...base,
      activations: { ...base.activations },
      display: { ...base.display },
    };
  }

  return {
    schemaVersion: DEFAULT_SETTINGS.schemaVersion,
    enabled: patch.enabled ?? base.enabled,
    activations: {
      keyboard: patch.activations?.keyboard ?? base.activations.keyboard,
      contextMenu: patch.activations?.contextMenu ?? base.activations.contextMenu,
      selectionIcon: patch.activations?.selectionIcon ?? base.activations.selectionIcon,
    },
    presentationMode: patch.presentationMode ?? base.presentationMode,
    dictionarySource: patch.dictionarySource ?? base.dictionarySource,
    onlineProvider: patch.onlineProvider ?? base.onlineProvider,
    display: {
      theme: patch.display?.theme ?? base.display.theme,
      showPhonetics: patch.display?.showPhonetics ?? base.display.showPhonetics,
      showAudio: patch.display?.showAudio ?? base.display.showAudio,
      showExamples: patch.display?.showExamples ?? base.display.showExamples,
      showSynonyms: patch.display?.showSynonyms ?? base.display.showSynonyms,
      maxDefinitionsPerPos:
        patch.display?.maxDefinitionsPerPos ?? base.display.maxDefinitionsPerPos,
      showAttribution: patch.display?.showAttribution ?? base.display.showAttribution,
    },
  };
}

/**
 * Migrates legacy or unversioned persisted settings objects forward to the current schema
 * without silently resetting valid user preferences.
 */
export function migrateStoredSettings(raw: unknown): Partial<UserSettings> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = { ...(raw as Record<string, unknown>) };

  // Example forward-compatible v0 -> v1 normalization (handles flat legacy keys if present)
  const schemaVersion = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 0;
  if (schemaVersion < 1) {
    if (!obj.activations && typeof obj.enableSelectionIcon === 'boolean') {
      obj.activations = { selectionIcon: obj.enableSelectionIcon };
    }
    if (!obj.display && typeof obj.theme === 'string') {
      obj.display = { theme: obj.theme };
    }
  }

  return sanitizeSettingsPatch(obj);
}

export class SettingsStore {
  private readonly storage: KeyValueStorage;

  constructor(storage: KeyValueStorage) {
    this.storage = storage;
  }

  public async get(): Promise<UserSettings> {
    try {
      const stored = await this.storage.get(SETTINGS_STORAGE_KEY);
      const migrated = migrateStoredSettings(stored);
      return mergeSettings(DEFAULT_SETTINGS, migrated);
    } catch {
      return mergeSettings(DEFAULT_SETTINGS);
    }
  }

  public async update(patch: Partial<UserSettings>): Promise<UserSettings> {
    const current = await this.get();
    const sanitized = sanitizeSettingsPatch(patch);
    const next = mergeSettings(current, sanitized);
    await this.storage.set(SETTINGS_STORAGE_KEY, next);
    return next;
  }

  public async reset(): Promise<UserSettings> {
    const fresh = mergeSettings(DEFAULT_SETTINGS);
    await this.storage.set(SETTINGS_STORAGE_KEY, fresh);
    return fresh;
  }
}
