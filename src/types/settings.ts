export type PresentationMode = 'floating' | 'sidebar' | 'popup';

export type DictionarySourceMode =
  'auto' | 'online-first' | 'offline-only' | 'online-with-fallback';

export type OnlineProviderId = 'free-dictionary-api' | 'freedictionaryapi-com';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface ActivationSettings {
  keyboard: boolean;
  contextMenu: boolean;
  selectionIcon: boolean;
}

export interface DisplaySettings {
  theme: ThemePreference;
  showPhonetics: boolean;
  showAudio: boolean;
  showExamples: boolean;
  showSynonyms: boolean;
  maxDefinitionsPerPos: number;
  showAttribution: boolean;
}

export interface UserSettings {
  schemaVersion: number;
  enabled: boolean;
  activations: ActivationSettings;
  presentationMode: PresentationMode;
  dictionarySource: DictionarySourceMode;
  onlineProvider: OnlineProviderId;
  display: DisplaySettings;
}

export const DEFAULT_SETTINGS: UserSettings = {
  schemaVersion: 1,
  enabled: true,
  activations: {
    keyboard: true,
    contextMenu: true,
    selectionIcon: true,
  },
  presentationMode: 'floating',
  dictionarySource: 'auto',
  onlineProvider: 'free-dictionary-api',
  display: {
    theme: 'system',
    showPhonetics: true,
    showAudio: true,
    showExamples: true,
    showSynonyms: true,
    maxDefinitionsPerPos: 2,
    showAttribution: true,
  },
};
